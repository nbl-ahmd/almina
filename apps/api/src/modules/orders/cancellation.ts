import { ObjectId, type Db, type Document } from 'mongodb';
import { cancellationDecisionSchema, type Staff } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { branchOrderFilter } from './routing.js';
import { orderFilter } from './repository.js';
import { historicalStatus } from './status.js';
import { z } from 'zod';

const open = ['pending', 'confirmed', 'packed'];
// Same shape the status change uses to make sure the order is still in the state this decision was made against.
const unchanged = (order: Document) => order.status !== undefined ? { status: order.status }
  : { status: { $exists: false }, dispatched: order.dispatched ?? { $exists: false }, canceled: order.canceled ?? { $exists: false } };

/**
 * A pharmacist or office user cannot cancel an order. They file a request that an administrator approves (by cancelling) or
 * declines. Filing it changes nothing about stock, payment or the customer; it only holds the order where it is.
 */
export async function requestCancellation(db: Db, id: string, input: { handledBy: string; cancelReason?: string | undefined; cancelNote?: string | undefined }, staff: Staff) {
  const query = { maxTimeMS: 3000 };
  const order = await db.collection('orders').findOne({ ...await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff)), _id: new ObjectId(id) }, query);
  if (!order) throw new HttpError(404, 'NOT_FOUND');
  const current = historicalStatus(order);
  if (current === 'cancelled') return { status: current };
  if (!open.includes(current) || order.dispatched === true) throw new HttpError(409, 'INVALID_TRANSITION');
  if (order.cancellationRequest?.state === 'pending') return { status: current, cancellationRequested: true };
  const updated = await db.collection('orders').updateOne({ _id: order._id, ...unchanged(order), 'cancellationRequest.state': { $ne: 'pending' } }, { $set: { cancellationRequest: {
    state: 'pending', at: new Date(), actorId: new ObjectId(staff.id), handledBy: input.handledBy, reason: input.cancelReason,
    ...(input.cancelNote ? { note: input.cancelNote } : {}) } } }, query);
  if (updated.modifiedCount !== 1) throw new HttpError(409, 'INVALID_TRANSITION');
  return { status: current, cancellationRequested: true };
}

/** An administrator turns a request down. The order carries on, and the request stays on record as declined. */
export async function declineCancellation(db: Db, id: string, raw: unknown, staff: Staff) {
  if (staff.role !== 'admin') throw new HttpError(403, 'FORBIDDEN');
  const parsed = cancellationDecisionSchema.safeParse(raw ?? {});
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const decidedBy = parsed.data.handledBy ?? (staff.name || staff.username);
  if (!z.string().min(1).safeParse(decidedBy).success) throw new HttpError(400, 'INVALID_REQUEST');
  const order = await db.collection('orders').findOne({ ...await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff)), _id: new ObjectId(id) }, { maxTimeMS: 3000 });
  if (!order) throw new HttpError(404, 'NOT_FOUND');
  if (order.cancellationRequest?.state === 'declined') return { status: historicalStatus(order) };
  const updated = await db.collection('orders').updateOne({ _id: order._id, ...unchanged(order), 'cancellationRequest.state': 'pending' },
    { $set: { 'cancellationRequest.state': 'declined', 'cancellationRequest.decidedAt': new Date(), 'cancellationRequest.decidedBy': decidedBy, 'cancellationRequest.decidedById': new ObjectId(staff.id) } }, { maxTimeMS: 3000 });
  if (updated.modifiedCount !== 1) throw new HttpError(409, 'INVALID_TRANSITION');
  return { status: historicalStatus(order) };
}
