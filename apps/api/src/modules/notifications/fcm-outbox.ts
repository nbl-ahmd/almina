import { createHash, randomUUID } from 'node:crypto';
import type { Db, Document } from 'mongodb';
import { earliestDue, wakeLoop, type Wake } from './wake.js';
import { historicalStatus } from '../orders/status.js';
import { routingRecipients } from '../orders/routing.js';
import { bounded } from '../operations/lifecycle.js';
import { FcmFailure } from './fcm.js';

type RecordDocument = Document & { _id: string };
const NON_ORDER_KINDS = ['stock-alert', 'operational-alert', 'test-notification'];
const TERMINAL = ['accepted', 'failed', 'uncertain', 'skipped'];
const MAX_ATTEMPTS = 4, MAX_USERS = 200, MAX_DEVICES = 300;
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
/** One receipt per order job and per phone token. A new token (a reinstall) is a new phone and may be alerted once. */
export const deviceReceiptId = (job: string, installId: string, token: string) => sha(`${job}:${installId}:${sha(token)}`);

/**
 * Sends the new-order alert to staff phones that run the Android app. It reads the order jobs the Web Push worker reads but owns
 * separate `fcm*` fields and a separate receipt collection, so nothing here can change, delay or fail a Web Push job.
 * A receipt is written before every send; an unknown outcome is never sent again.
 */
export async function fcmOrderOutbox(getDb: () => Promise<Db> | Db, options: {
  send: (token: string, signal: AbortSignal) => Promise<void>; onFailure: () => void;
  intervalMs?: number; sendTimeoutMs?: number; wake?: Wake;
}) {
  const interval = options.intervalMs ?? 1000, deadline = options.sendTimeoutMs ?? 8000;
  if (!Number.isInteger(interval) || interval < 1 || interval > 60000 || !Number.isInteger(deadline) || deadline < 1 || deadline > 15000) throw new Error('Invalid FCM worker bounds');
  const query = { timeoutMS: 3000 };
  const initialDb = await getDb();
  // Orders that existed before this feature was switched on are never alerted retroactively.
  const control = await initialDb.collection<RecordDocument>('notification_controls').findOneAndUpdate({ _id: 'staff-order-fcm-v1' }, { $setOnInsert: { enabledAt: new Date() } },
    { ...query, upsert: true, returnDocument: 'after', writeConcern: { w: 'majority' } });
  if (!(control?.enabledAt instanceof Date)) throw new Error('Invalid FCM activation record');
  const enabledAt = control.enabledAt;
  let stopped = false, running: Promise<void> | undefined;

  async function run() {
    let db: Db | undefined, job: RecordDocument | null = null;
    const token = randomUUID(), inFlight = new Set<AbortController>();
    try {
      db = await getDb(); const now = new Date(), jobs = db.collection<RecordDocument>('order_outbox');
      job = await jobs.findOneAndUpdate({ createdAt: { $gte: enabledAt }, kind: { $nin: NON_ORDER_KINDS }, fcmState: { $nin: ['done', 'failed'] }, $and: [
        { $or: [{ fcmNextAttemptAt: { $exists: false } }, { fcmNextAttemptAt: { $lte: now } }] },
        { $or: [{ fcmLeaseUntil: { $exists: false } }, { fcmLeaseUntil: { $lte: now } }] },
      ] }, { $set: { fcmLeaseToken: token, fcmLeaseUntil: new Date(Date.now() + 90000) } }, { ...query, sort: { createdAt: 1, _id: 1 }, returnDocument: 'after' });
      if (!job) return;
      const claimed = job, release = { $unset: { fcmLeaseToken: '', fcmLeaseUntil: '', fcmNextAttemptAt: '' } };
      const finish = (state: 'done' | 'failed') => jobs.updateOne({ _id: claimed._id, fcmLeaseToken: token }, { ...release, $set: { fcmState: state } }, query);
      const order = await db.collection('orders').findOne({ _id: claimed.orderId }, { ...query, projection: { deliveryAssignment: 1, branchRouting: 1, 'customer.city': 1, 'customer.emirate': 1,
        routing: 1, payment: 1, status: 1, canceled: 1, dispatched: 1 } });
      // The same "still worth alerting" rule as Web Push: only unconfirmed orders, and online payments only once paid.
      if (!order || historicalStatus(order) !== 'pending' || (order.payment?.provider === 'stripe' && (order.payment.testMode !== false || order.payment.state !== 'paid' || order.payment.refundRequested))) { await finish('done'); return; }
      const scope = { ...await routingRecipients(db, order) }; delete scope.subscription; // The Web Push browser-subscription requirement does not apply to phones.
      const users = await db.collection('users').find(scope, { ...query, projection: { _id: 1 }, limit: MAX_USERS }).toArray();
      const optedOut = new Set((await db.collection<RecordDocument>('staff_alert_preferences').find({ _id: { $in: users.map(user => String(user._id)) }, pushOrders: false },
        { ...query, projection: { _id: 1 } }).toArray()).map(row => row._id));
      const owners = users.filter(user => !optedOut.has(String(user._id))).map(user => user._id);
      const devices = owners.length ? await db.collection('staff_devices').find({ userId: { $in: owners }, disabled: { $ne: true }, kind: 'android-fcm' },
        { ...query, projection: { _id: 1, installId: 1, token: 1 }, limit: MAX_DEVICES }).toArray() : [];
      if (!devices.length) { await finish('done'); return; }

      const receipts = db.collection<RecordDocument>('staff_device_deliveries'), write = { ...query, writeConcern: { w: 'majority' as const } };
      const outcomes = await Promise.all(devices.map(async (device): Promise<'done' | 'retry'> => {
        const id = deviceReceiptId(claimed._id, String(device.installId), String(device.token));
        try { await receipts.insertOne({ _id: id, jobId: claimed._id, installId: device.installId, state: 'pending', attempts: 0, createdAt: now }, write); }
        catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error; }
        const receipt = await receipts.findOne({ _id: id }, query);
        if (!receipt || TERMINAL.includes(receipt.state)) return 'done';
        if (receipt.state === 'sending') { await receipts.updateOne({ _id: id, state: 'sending' }, { $set: { state: 'uncertain' } }, write); return 'done'; } // A crash mid-send: never resend.
        if (receipt.state !== 'pending' && receipt.state !== 'retry') return 'done';
        const claim = await receipts.updateOne({ _id: id, state: receipt.state, attempts: receipt.attempts }, { $set: { state: 'sending' }, $inc: { attempts: 1 } }, write);
        if (claim.modifiedCount !== 1) return 'retry';
        const cancel = new AbortController(); inFlight.add(cancel);
        try { await bounded(options.send(String(device.token), cancel.signal), deadline); }
        catch (error) {
          cancel.abort(); options.onFailure();
          const kind = error instanceof FcmFailure ? error.kind : 'uncertain', attempts = Number(receipt.attempts) + 1;
          if (kind === 'unregistered' || kind === 'invalidToken') // Only the token is blamed; a rejected request or setup never disables a phone.
            await db!.collection('staff_devices').updateOne({ _id: device._id, token: device.token }, { $set: { disabled: true, disabledReason: kind, disabledAt: new Date() } }, query);
          const retry = kind === 'retryable' && attempts < MAX_ATTEMPTS;
          await receipts.updateOne({ _id: id, state: 'sending' }, { $set: { state: retry ? 'retry' : kind === 'uncertain' ? 'uncertain' : 'failed', failure: kind } }, write);
          return retry ? 'retry' : 'done';
        }
        finally { inFlight.delete(cancel); }
        await receipts.updateOne({ _id: id, state: 'sending' }, { $set: { state: 'accepted', acceptedAt: new Date() } }, write);
        return 'done';
      }));
      if (outcomes.includes('retry')) {
        const attempts = Number(claimed.fcmAttempts ?? 0) + 1;
        await jobs.updateOne({ _id: claimed._id, fcmLeaseToken: token }, { $set: { fcmNextAttemptAt: new Date(Date.now() + Math.min(60000, 5000 * 2 ** Math.min(attempts - 1, 4))) },
          $unset: { fcmLeaseToken: '', fcmLeaseUntil: '' }, $inc: { fcmAttempts: 1 } }, query);
        return;
      }
      await finish('done');
    } catch {
      for (const pending of inFlight) pending.abort();
      options.onFailure();
      // Receipts already written stay as they are, so a database outage cannot cause a resend.
      if (db && job) await db.collection<RecordDocument>('order_outbox').updateOne({ _id: job._id, fcmLeaseToken: token },
        { $set: { fcmNextAttemptAt: new Date(Date.now() + 10000) }, $unset: { fcmLeaseToken: '', fcmLeaseUntil: '' } }, query).catch(() => undefined);
    }
  }
  function tick() { if (stopped) return Promise.resolve(); if (!running) running = run().finally(() => { running = undefined; }); return running; }
  const nextDue = async () => { const open = { createdAt: { $gte: enabledAt }, kind: { $nin: NON_ORDER_KINDS }, fcmState: { $nin: ['done', 'failed'] } };
    return earliestDue((await getDb()).collection<RecordDocument>('order_outbox'), [{ filter: open, field: 'fcmNextAttemptAt' }, { filter: open, field: 'fcmLeaseUntil' }]); };
  const loop = wakeLoop(tick, { fastMs: interval, slowMs: 120000, wake: options.wake, nextDue });
  return { tick, async stop() { stopped = true; loop.stop(); await running; } };
}
