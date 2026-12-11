import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ObjectId, type Collection, type Db, type Document } from 'mongodb';
import { reviewRequestSettingsInputSchema, type ReviewRequestBranch, type ReviewRequestSettings } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { createEventWorker } from '../operations/event-worker.js';
import { earliestDue, type LocalWriteSignal } from '../notifications/wake.js';
import { EmailBudgetExceeded, emailHash, resendReady, sendApplicationEmail, type RenderedContent } from '../notifications/provider.js';
import { reviewRequestEmail } from '../notifications/order-email-html.js';
import { issuingBranch } from '../orders/vat-receipts.js';
import { readOrderRouting } from '../orders/routing.js';
import { pharmacyProfile } from './repository.js';

/** One Google review request per dispatched retail order, sent the day after dispatch.
 *
 *  - Asked: every retail order dispatched after the switch was turned on (owner decision, 7 December 2026). Not asked: wholesale,
 *    cancelled or refunded orders, unpaid or test card orders, addresses that opted out, unsubscribed, bounced or complained, and
 *    anyone asked in the last 90 days.
 *  - The order transition is not touched: dispatched orders are discovered by reading `orders`.
 *  - Each request is sent at most once. A send whose outcome is unknown is marked `uncertain` and never retried automatically. */
const HOUR = 3600000, DAY = 24 * HOUR;
export const REVIEW_DELAY_MS = DAY;
const EXPIRE_AFTER_MS = 3 * DAY, REPEAT_GAP_MS = 90 * DAY, LEASE_MS = 60000;
const query = { maxTimeMS: 3000 };
const settingsId = 'review-requests';
type Row = Document & { _id: ObjectId };
type Keyed = Document & { _id: string };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

export async function readReviewRequestSettings(db: Db): Promise<ReviewRequestSettings> {
  const row = await db.collection<Keyed>('growth_settings').findOne({ _id: settingsId }, query);
  const fallbackUrl = (await pharmacyProfile(db, true)).googleReviewUrl;
  const branches = Array.isArray(row?.branches) ? row!.branches as ReviewRequestBranch[] : [];
  return { revision: Number(row?.revision ?? 0), enabled: row?.enabled === true, branches: branches.map(({ branchId, url, googleName }) => ({ branchId, url, googleName: googleName ?? '' })),
    enabledAt: row?.enabledAt instanceof Date ? row.enabledAt.toISOString() : null, fallbackUrl, emailReady: resendReady(true) };
}

/** Admin only (enforced by the route). Revisioned, so a stale editor gets a conflict instead of overwriting newer links. */
export async function saveReviewRequestSettings(db: Db, raw: unknown, actor: string, now = new Date()): Promise<ReviewRequestSettings> {
  if (!ObjectId.isValid(actor)) throw new HttpError(400, 'INVALID_REQUEST');
  const parsed = reviewRequestSettingsInputSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const routing = await readOrderRouting(db), stored = await readReviewRequestSettings(db);
  const known = (id: string) => routing.branches.some(branch => branch.id === id);
  // A removed branch's row is dropped quietly; an id that never existed is refused.
  if (parsed.data.branches.some(branch => !known(branch.branchId) && !stored.branches.some(row => row.branchId === branch.branchId))) throw new HttpError(400, 'INVALID_REQUEST');
  const branches = parsed.data.branches.filter(branch => known(branch.branchId));
  // The start time moves only when the switch goes from off to on, so turning it on never reaches orders dispatched while it was off.
  const enabledAt = parsed.data.enabled ? (stored.enabled && stored.enabledAt ? new Date(stored.enabledAt) : now) : null;
  try {
    const result = await db.collection<Keyed>('growth_settings').updateOne({ _id: settingsId, revision: parsed.data.revision },
      { $set: { enabled: parsed.data.enabled, enabledAt, branches, revision: parsed.data.revision + 1, updatedAt: now, updatedBy: actor } }, { upsert: parsed.data.revision === 0 });
    if (!result.matchedCount && !result.upsertedCount) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
    throw error;
  }
  return readReviewRequestSettings(db);
}

/** Possession of the 43-character token from the email is the only authority needed, like the reminder unsubscribe link.
 *  Returns true when the token belonged to a review request. */
export async function stopReviewRequests(db: Db, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpError(400, 'INVALID_REQUEST');
  const row = await db.collection<Row>('review_requests').findOne({ unsubscribeHash: hash(token) }, { ...query, projection: { recipientHash: 1 } });
  if (typeof row?.recipientHash !== 'string') return false;
  await db.collection<Keyed>('review_request_optouts').updateOne({ _id: row.recipientHash }, { $setOnInsert: { at: new Date() } }, { upsert: true, ...query });
  return true;
}

export function dispatchedAt(order: Document): Date | null {
  const entry = (Array.isArray(order.statusHistory) ? order.statusHistory as Document[] : []).filter(item => item?.status === 'dispatched').at(-1);
  return entry?.at instanceof Date ? entry.at : null;
}
/** Same rule as the staff order email: an online card order that is unpaid, still in test mode or being refunded is not a sale. */
const unpaidOnline = (order: Document) => order.payment?.provider === 'stripe' && (order.payment.testMode !== false || Boolean(order.payment.refundRequested)
  // A refund for units that could not be supplied leaves a real, delivered sale.
  || (order.payment.state !== 'paid' && !(order.payment.state === 'partially_refunded' && order.payment.partialRefund)));
const retail = (order: Document) => order.schemaVersion === 2 && order.status === 'dispatched' && order.channel !== 'wholesale' && !unpaidOnline(order);

/** Queues a request for each retail order dispatched since the switch was turned on (and within the expiry window). Inserting a
 *  queue row that already exists is a no-op, so this is safe to run on every wake. */
async function discover(db: Db, rows: Collection<Row>, since: Date, now: Date) {
  // `commerce_order_status` (status, _id) serves this: an order dispatched in the window was placed well within the last 30 days.
  const candidates = await db.collection('orders').find({ status: 'dispatched', schemaVersion: 2, channel: { $ne: 'wholesale' }, _id: { $gte: ObjectId.createFromTime(Math.floor((since.getTime() - 30 * DAY) / 1000)) } },
    { ...query, projection: { statusHistory: 1 }, sort: { _id: -1 }, limit: 500 }).toArray();
  const fresh = candidates.flatMap(order => { const at = dispatchedAt(order); return at && at >= since && at <= now ? [{ _id: order._id as ObjectId, at }] : []; });
  if (!fresh.length) return;
  const existing = new Set((await rows.find({ _id: { $in: fresh.map(order => order._id) } }, { ...query, projection: { _id: 1 } }).toArray()).map(row => String(row._id)));
  const missing = fresh.filter(order => !existing.has(String(order._id)));
  if (!missing.length) return;
  try {
    await rows.insertMany(missing.map(order => ({ _id: order._id, state: 'waiting', dispatchedAt: order.at, dueAt: new Date(order.at.getTime() + REVIEW_DELAY_MS),
      expiresAt: new Date(order.at.getTime() + EXPIRE_AFTER_MS), createdAt: now })), { ordered: false, ...query });
  } catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 11000) && !String(error).includes('E11000')) throw error; }
}

export type ReviewDelivery = { to: string; eventId: string; stopUrl: string; content: RenderedContent };
async function deliver(db: Db, message: ReviewDelivery) {
  await sendApplicationEmail(db, { kind: 'review-request', to: message.to, eventId: message.eventId, variables: { CANCEL_URL: message.stopUrl }, content: message.content });
}

export function reviewRequestWorker(getDb: () => Promise<Db>, options: { local?: LocalWriteSignal; origin: string; send?: (message: ReviewDelivery) => Promise<void>;
  enabled?: () => boolean; now?: () => Date; onFailure?: () => void }) {
  const origin = new URL(options.origin);
  if (origin.username || origin.password || origin.pathname !== '/' || !['http:', 'https:'].includes(origin.protocol) || origin.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(origin.hostname)) throw new Error('Invalid review request origin');

  async function run(): Promise<boolean> {
    if (!(options.enabled ?? (() => resendReady(true)))()) return false;
    const db = await getDb(), now = options.now?.() ?? new Date(), settings = await readReviewRequestSettings(db);
    if (!settings.enabled || !settings.enabledAt) return false;
    const enabledAt = new Date(settings.enabledAt), rows = db.collection<Row>('review_requests');
    await discover(db, rows, new Date(Math.max(enabledAt.getTime(), now.getTime() - EXPIRE_AFTER_MS)), now);
    await rows.updateMany({ state: 'sending', leaseUntil: { $lte: now } }, { $set: { state: 'uncertain', updatedAt: now }, $unset: { leaseToken: '', leaseUntil: '' } }, query);
    const leaseToken = randomUUID();
    const row = await rows.findOneAndUpdate({ $or: [{ state: 'waiting', dueAt: { $lte: now } }, { state: 'processing', leaseUntil: { $lte: now } }] },
      { $set: { state: 'processing', leaseToken, leaseUntil: new Date(now.getTime() + LEASE_MS) } }, { returnDocument: 'after', sort: { dueAt: 1 }, ...query });
    if (!row) return false;
    const finish = (state: string, extra: Document = {}) => rows.updateOne({ _id: row._id, leaseToken }, { $set: { state, ...extra, updatedAt: now }, $unset: { leaseToken: '', leaseUntil: '' } }, query);
    try {
      if (row.expiresAt <= now) { await finish('expired'); return true; }
      const order = await db.collection('orders').findOne({ _id: row._id }, { ...query, projection: { orderId: 1, schemaVersion: 1, status: 1, channel: 1, payment: 1, statusHistory: 1, branchRouting: 1, deliveryAssignment: 1, 'customer.name': 1, 'customer.email': 1 } });
      if (!order || !retail(order)) { await finish('skipped', { reason: 'not-eligible' }); return true; }
      const at = dispatchedAt(order);
      if (!at || at < enabledAt) { await finish('skipped', { reason: 'before-enabled' }); return true; }
      const email = typeof order.customer?.email === 'string' ? order.customer.email.trim().toLowerCase() : '';
      if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) { await finish('skipped', { reason: 'no-email' }); return true; }
      const recipientHash = emailHash(email);
      // Checked here, not left to the provider: a refused address must be skipped, not recorded as an uncertain send.
      if (await db.collection<Keyed>('review_request_optouts').findOne({ _id: recipientHash }, { ...query, projection: { _id: 1 } })) { await finish('skipped', { reason: 'opted-out', recipientHash }); return true; }
      if (await db.collection<Keyed>('email_suppressions').findOne({ _id: recipientHash }, { ...query, projection: { _id: 1 } })) { await finish('skipped', { reason: 'suppressed', recipientHash }); return true; }
      const recent = await rows.findOne({ recipientHash, state: { $in: ['sending', 'sent', 'uncertain'] }, sentAt: { $gte: new Date(now.getTime() - REPEAT_GAP_MS) } }, { ...query, projection: { _id: 1 } });
      if (recent) { await finish('skipped', { reason: 'recently-asked', recipientHash }); return true; }
      const branchId = await issuingBranch(db, order);
      const own = settings.branches.find(branch => branch.branchId === branchId);
      const reviewUrl = own?.url || settings.fallbackUrl;
      if (!reviewUrl) { await finish('skipped', { reason: 'no-link', recipientHash, ...(branchId ? { branchId } : {}) }); return true; }
      const branchName = branchId ? (await readOrderRouting(db)).branches.find(branch => branch.id === branchId)?.name : undefined;
      const token = randomBytes(32).toString('base64url'), stopUrl = new URL('/unsubscribe?for=reviews&token=' + token, origin).href;
      const content = reviewRequestEmail({ customerName: String(order.customer?.name ?? ''), orderId: String(order.orderId ?? ''), reviewUrl, stopUrl, origin: origin.origin,
        ...(branchName ? { branchName } : {}), ...(own?.googleName ? { googleName: own.googleName } : {}) });
      const claimed = await rows.updateOne({ _id: row._id, state: 'processing', leaseToken },
        { $set: { state: 'sending', unsubscribeHash: hash(token), recipientHash, sentAt: now, leaseUntil: new Date(now.getTime() + LEASE_MS), ...(branchId ? { branchId } : {}) } }, query);
      if (!claimed.modifiedCount) return true;
      try {
        await (options.send ?? (message => deliver(db, message)))({ to: email, eventId: `review-request:${String(row._id)}`, stopUrl, content });
        await rows.updateOne({ _id: row._id, state: 'sending', leaseToken }, { $set: { state: 'sent', updatedAt: now }, $unset: { leaseToken: '', leaseUntil: '' } }, query);
      } catch (error) {
        // Out of daily email budget: nothing was sent, so try again in an hour (the request still expires on time).
        if (error instanceof EmailBudgetExceeded) await rows.updateOne({ _id: row._id, state: 'sending', leaseToken }, { $set: { state: 'waiting', dueAt: new Date(now.getTime() + HOUR) }, $unset: { leaseToken: '', leaseUntil: '', unsubscribeHash: '', sentAt: '' } }, query);
        else { await rows.updateOne({ _id: row._id, state: 'sending', leaseToken }, { $set: { state: 'uncertain', updatedAt: now }, $unset: { leaseToken: '', leaseUntil: '' } }, query); options.onFailure?.(); }
      }
    } catch { await rows.updateOne({ _id: row._id, state: 'processing', leaseToken }, { $set: { state: 'waiting' }, $unset: { leaseToken: '', leaseUntil: '' } }, query).catch(() => undefined); options.onFailure?.(); }
    return true;
  }

  // Wakes when an order or a queued request is written, and when the next queued request falls due. Idle otherwise.
  const nextDue = async () => earliestDue((await getDb()).collection('review_requests'),
    [{ filter: { state: 'waiting' }, field: 'dueAt' }, { filter: { state: { $in: ['processing', 'sending'] } }, field: 'leaseUntil' }]);
  const worker = createEventWorker(run, { local: options.local, collections: ['orders', 'review_requests'], debounceMs: 2000, drainMs: 1000, nextDue, onError: () => options.onFailure?.() });
  // Without the local write signal (the standalone API) new dispatches are found by a slow sweep instead.
  const sweep = options.local ? undefined : setInterval(() => { void worker.tick(); }, 15 * 60000);
  sweep?.unref();
  return { tick: () => worker.tick(), async stop() { if (sweep) clearInterval(sweep); await worker.stop(); }, run };
}
