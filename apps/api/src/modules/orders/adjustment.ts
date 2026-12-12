import { ObjectId, type Db, type Document } from 'mongodb';
import { adjustQuote, orderAdjustmentInputSchema, orderFulfilmentSchema, quoteDtoSchema, type OrderFulfilment, type Quote, type Staff } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { branchOrderFilter } from './routing.js';
import { orderFilter } from './repository.js';
import { historicalStatus } from './status.js';
import { queueCustomerUpdate } from './customer-updates.js';

const query = { maxTimeMS: 3000 };
const open = ['pending', 'confirmed', 'packed'];
const quantitiesOf = (totals: Quote) => new Map(totals.lines.map(line => [line.productId, line.quantity]));

function stored(order: Document) {
  const ordered = quoteDtoSchema.safeParse(order.totals);
  const supplied = order.adjustment ? quoteDtoSchema.safeParse(order.adjustment.totals) : ordered;
  return ordered.success && supplied.success ? { ordered: ordered.data, supplied: supplied.data, revision: Number(order.adjustment?.revision ?? 0) } : null;
}
/** Whether staff may still lower quantities. A card order must be cleanly paid: nothing else is moving its money. */
function adjustable(order: Document) {
  return order.schemaVersion === 2 && open.includes(historicalStatus(order)) && order.inventory?.restored !== true
    && (order.payment?.provider !== 'stripe' || (order.payment.testMode === false && order.payment.state === 'paid' && !order.payment.refundRequested && !order.payment.refundIssue));
}

/** The staff view. Absent for historical orders without line snapshots. */
export function orderFulfilment(order: Document): OrderFulfilment | null {
  const values = order.schemaVersion === 2 ? stored(order) : null;
  if (!values) return null;
  const adjustment = order.adjustment as Document | undefined, partial = order.payment?.partialRefund as Document | undefined;
  const refundMinor = Number(adjustment?.refundMinor ?? 0);
  const parsed = orderFulfilmentSchema.safeParse({ revision: values.revision, adjustable: adjustable(order), ordered: values.ordered, supplied: values.supplied,
    ...(typeof adjustment?.reason === 'string' ? { reason: adjustment.reason } : {}), ...(adjustment?.at instanceof Date ? { adjustedAt: adjustment.at.toISOString() } : {}),
    ...(order.payment?.provider === 'stripe' && refundMinor > 0 ? { refund: { amountMinor: refundMinor,
      state: !partial ? 'on_dispatch' : order.payment.refundIssue ? 'attention' : partial.state === 'sent' ? 'sent' : 'requested' } } : {}) });
  return parsed.success ? parsed.data : null;
}

/** Records that less than ordered will be supplied, after the customer agreed. Stock is not touched: the missing units are
 *  not on the shelf, so they must not return to sale. No money moves here; a card refund is requested at dispatch. */
export async function adjustOrder(db: Db, id: string, raw: unknown, staff: Staff, cardPayments: boolean) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, 'INVALID_REQUEST');
  const parsed = orderAdjustmentInputSchema.safeParse(raw);
  if (!parsed.success || new Set(parsed.data.items.map(item => item.productId)).size !== parsed.data.items.length) throw new HttpError(400, 'INVALID_REQUEST');
  const input = parsed.data, session = db.client.startSession();
  // Same rule as every other step: a shared store login must say who, a personal account is recorded under its own name.
  const handledBy = input.handledBy ?? (staff.accountType === 'branch' ? undefined : (staff.name || staff.username || 'Staff account'));
  if (!handledBy) throw new HttpError(400, 'INVALID_REQUEST');
  let outcome: { revision: number; totalMinor: number; refundMinor: number } | undefined;
  try {
    await session.withTransaction(async () => {
      outcome = undefined;
      const order = await db.collection('orders').findOne({ ...await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff), session), _id: new ObjectId(id) }, { ...query, session });
      if (!order) throw new HttpError(404, 'NOT_FOUND');
      if (!adjustable(order) || (order.payment?.provider === 'stripe' && !cardPayments)) throw new HttpError(409, 'INVALID_TRANSITION');
      const values = stored(order);
      if (!values) throw new HttpError(409, 'INVALID_TRANSITION');
      const current = quantitiesOf(values.supplied), result = () => ({ revision: values.revision, totalMinor: values.supplied.totalMinor, refundMinor: values.ordered.totalMinor - values.supplied.totalMinor });
      if (input.revision !== values.revision) {
        // A repeated submission of the change already saved answers the same way; anything else must be reviewed again.
        if (input.revision === values.revision - 1 && input.items.every(item => (current.get(item.productId) ?? 0) === item.quantity)) { outcome = result(); return; }
        throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
      }
      const next = new Map(values.ordered.lines.map(line => [line.productId, current.get(line.productId) ?? 0]));
      const changes = input.items.flatMap(item => {
        const from = next.get(item.productId);
        if (from === undefined || item.quantity > from) throw new HttpError(400, 'INVALID_REQUEST');
        if (item.quantity === from) return [];
        next.set(item.productId, item.quantity);
        return [{ productId: item.productId, from, to: item.quantity }];
      });
      // Supplying nothing is a cancellation, which has its own rules.
      if (!changes.length || ![...next.values()].some(quantity => quantity > 0)) throw new HttpError(400, 'INVALID_REQUEST');
      const totals = quoteDtoSchema.parse(adjustQuote(values.ordered, next));
      const refundMinor = values.ordered.totalMinor - totals.totalMinor, revision = values.revision + 1, at = new Date(), actorId = new ObjectId(staff.id);
      if (refundMinor < 0) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
      const history = [...(Array.isArray(order.adjustment?.history) ? order.adjustment.history : []), { revision, at, actorId, handledBy, reason: input.reason, changes }];
      const updated = await db.collection('orders').updateOne({ _id: order._id, status: order.status, 'payment.refundRequested': { $ne: true },
        'adjustment.revision': values.revision || { $exists: false } },
      { $set: { adjustment: { revision, totals, refundMinor, reason: input.reason, customerAgreed: true, actorId, handledBy, at, history } } }, { ...query, session });
      if (updated.modifiedCount !== 1) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
      await queueCustomerUpdate(db, session, order._id, 'adjustment', revision);
      outcome = { revision, totalMinor: totals.totalMinor, refundMinor };
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
    if (!outcome) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
    return outcome;
  } finally { await session.endSession(); }
}
