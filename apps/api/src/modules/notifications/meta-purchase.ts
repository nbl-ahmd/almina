import { randomUUID } from 'node:crypto';
import type { Db, Document } from 'mongodb';
import { earliestDue, wakeLoop, type Wake } from './wake.js';

/** Server-side copy of the browser pixel's Purchase, through Meta's Conversions API. Off unless META_CAPI_ENABLED is exactly "true".
 *
 *  What makes it safe to run beside checkout:
 *  - a job exists only for an order whose shopper allowed analytics (the browser attaches the block, the server cannot see cookies);
 *  - the value is the stored order total, never a browser figure; nothing about products, names or contact details is sent;
 *  - it reads orders and writes only its own `meta_purchase_jobs`, so it cannot delay or fail e-mail, push, Stripe or checkout;
 *  - the shared `event_id` lets Meta count the browser and server copies as one sale, and a repeat of the same id as one sale too;
 *  - the shopper's IP address and browser string live only on the job, are removed when it finishes, and expire after 8 days anyway. */
export const metaCapiEnabled = (env: Record<string, string | undefined> = process.env) => env.META_CAPI_ENABLED === 'true';

export type MetaCapiConfig = { pixelId: string; accessToken: string; version: string; testEventCode?: string | undefined; origin: string };

/** Never returns a value or an error text. `undefined` means unusable: no sender exists. */
export function readMetaCapi(env: Record<string, string | undefined> = process.env): MetaCapiConfig | undefined {
  const pixelId = env.META_PIXEL_ID?.trim(), accessToken = env.META_CAPI_ACCESS_TOKEN?.trim();
  const version = env.META_GRAPH_VERSION?.trim() || 'v25.0', test = env.META_CAPI_TEST_EVENT_CODE?.trim();
  const origin = (env.GROWTH_WEB_ORIGIN?.trim() || 'https://alminapharmacy.com').replace(/\/+$/, '');
  if (!pixelId || !/^\d{8,20}$/.test(pixelId) || !accessToken || !/^[A-Za-z0-9_-]{20,600}$/.test(accessToken) || !/^v\d{1,2}\.\d$/.test(version)) return undefined;
  if (test !== undefined && test !== '' && !/^TEST[A-Za-z0-9]{1,30}$/.test(test)) return undefined;
  if (!/^https:\/\/[a-z0-9.-]+$/.test(origin)) return undefined;
  return { pixelId, accessToken, version, ...(test ? { testEventCode: test } : {}), origin };
}

export class MetaFailure extends Error {
  constructor(readonly kind: 'retryable' | 'rejected') { super('Meta delivery unavailable'); }
}

export type PurchaseJob = { orderId: unknown; eventId: string; fbp?: string; fbc?: string; ip?: string; userAgent?: string };
export type PurchaseOrder = { totals?: { totalMinor?: unknown }; createdAt?: unknown; payment?: { paidAt?: unknown } };

/** Value, currency and page address only: an order can hold medicines, so no products are named. */
export function purchaseEvent(job: PurchaseJob, order: PurchaseOrder, origin: string, nowSeconds: number) {
  const total = order.totals?.totalMinor;
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 1) return undefined;
  const at = order.payment?.paidAt instanceof Date ? order.payment.paidAt : order.createdAt instanceof Date ? order.createdAt : undefined;
  const eventTime = Math.min(nowSeconds, at ? Math.floor(at.getTime() / 1000) : nowSeconds);
  return { event_name: 'Purchase', event_time: eventTime, event_id: job.eventId, action_source: 'website', event_source_url: `${origin}/checkout`,
    user_data: { ...(job.ip ? { client_ip_address: job.ip } : {}), ...(job.userAgent ? { client_user_agent: job.userAgent } : {}),
      ...(job.fbp ? { fbp: job.fbp } : {}), ...(job.fbc ? { fbc: job.fbc } : {}) },
    custom_data: { currency: 'AED', value: Number((total / 100).toFixed(2)) } };
}

export type MetaSender = (events: ReturnType<typeof purchaseEvent>[], signal: AbortSignal) => Promise<void>;

/** One POST per event. The token travels in the request body, never in an address that a log could keep. */
export function createMetaSender(config: MetaCapiConfig, transport: typeof fetch = fetch): MetaSender {
  return async (events, signal) => {
    let response: Response;
    try {
      response = await transport(`https://graph.facebook.com/${config.version}/${config.pixelId}/events`, { method: 'POST', signal, redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: events, access_token: config.accessToken, ...(config.testEventCode ? { test_event_code: config.testEventCode } : {}) }) });
    } catch { throw new MetaFailure('retryable'); }
    if (response.ok) { await response.arrayBuffer().catch(() => undefined); return; }
    await response.arrayBuffer().catch(() => undefined);
    // Throttling and server trouble are tried again; a refused request (bad token, bad data) is not, because it would only be refused again.
    throw new MetaFailure(response.status === 429 || response.status >= 500 ? 'retryable' : 'rejected');
  };
}

type Job = Document & { _id: string };
const MAX_ATTEMPTS = 8, DAY = 86400000, MAX_AGE = 6 * DAY, CARD_WAIT = 2 * 3600000, CARD_RECHECK = 2 * 60000;
const strip = { ip: '', userAgent: '', fbp: '', fbc: '', leaseToken: '', leaseUntil: '' } as const;

/** What the order allows: send it, wait for the card payment, or drop it. */
export function purchaseDecision(order: Document | null, now: number, jobCreatedAt: Date): 'send' | 'wait' | 'skip' | 'expire' {
  if (!order || order.channel === 'wholesale' || order.canceled === true || ['cancelled', 'refunded'].includes(String(order.status))) return 'skip';
  if (order.payment?.provider !== 'stripe') return 'send';
  if (order.payment.testMode !== false || order.payment.refundRequested) return 'skip';
  if (order.payment.state === 'paid') return 'send';
  if (['awaiting_payment', 'processing'].includes(String(order.payment.state))) return now - jobCreatedAt.getTime() > CARD_WAIT ? 'expire' : 'wait';
  return 'skip';
}

export async function metaPurchaseWorker(getDb: () => Promise<Db> | Db, options: {
  send: MetaSender; origin: string; onFailure: () => void; intervalMs?: number; sendTimeoutMs?: number; wake?: Wake | undefined;
}) {
  const interval = options.intervalMs ?? 1000, deadline = options.sendTimeoutMs ?? 8000;
  if (!Number.isInteger(interval) || interval < 1 || interval > 60000 || !Number.isInteger(deadline) || deadline < 1 || deadline > 15000) throw new Error('Invalid Meta worker bounds');
  const query = { timeoutMS: 3000 };
  // Orders placed before this was switched on are never sent retroactively.
  const control = await (await getDb()).collection<Job>('notification_controls').findOneAndUpdate({ _id: 'meta-purchase-v1' }, { $setOnInsert: { enabledAt: new Date() } },
    { ...query, upsert: true, returnDocument: 'after', writeConcern: { w: 'majority' } });
  if (!(control?.enabledAt instanceof Date)) throw new Error('Invalid Meta activation record');
  const enabledAt = control.enabledAt;
  let stopped = false, running: Promise<void> | undefined;

  async function run() {
    let db: Db | undefined, job: Job | null = null;
    const token = randomUUID();
    try {
      db = await getDb(); const now = new Date(), jobs = db.collection<Job>('meta_purchase_jobs');
      job = await jobs.findOneAndUpdate({ createdAt: { $gte: enabledAt }, state: { $in: ['pending', 'retry'] }, $and: [
        { $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }] },
        { $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }] },
      ] }, { $set: { leaseToken: token, leaseUntil: new Date(Date.now() + 60000) } }, { ...query, sort: { createdAt: 1, _id: 1 }, returnDocument: 'after' });
      if (!job) return;
      const claimed = job;
      const finish = (state: 'done' | 'skipped' | 'expired' | 'failed') => jobs.updateOne({ _id: claimed._id, leaseToken: token },
        { $set: { state, finishedAt: new Date(), expiresAt: new Date(Date.now() + DAY) }, $unset: strip }, query);
      if (Date.now() - claimed.createdAt.getTime() > MAX_AGE) { await finish('expired'); return; }
      const order = await db.collection('orders').findOne({ _id: claimed.orderId }, { ...query, projection: { totals: 1, createdAt: 1, payment: 1, status: 1, canceled: 1, channel: 1 } });
      const decision = purchaseDecision(order, Date.now(), claimed.createdAt);
      if (decision === 'skip') { await finish('skipped'); return; }
      if (decision === 'expire') { await finish('expired'); return; }
      if (decision === 'wait') { await jobs.updateOne({ _id: claimed._id, leaseToken: token }, { $set: { nextAttemptAt: new Date(Date.now() + CARD_RECHECK) }, $unset: { leaseToken: '', leaseUntil: '' } }, query); return; }
      const event = purchaseEvent(claimed as unknown as PurchaseJob, order as PurchaseOrder, options.origin, Math.floor(Date.now() / 1000));
      if (!event) { await finish('skipped'); return; }
      const cancel = new AbortController(), timer = setTimeout(() => cancel.abort(), deadline);
      try { await options.send([event], cancel.signal); }
      catch (error) {
        options.onFailure();
        const attempts = Number(claimed.attempts ?? 0) + 1;
        if (error instanceof MetaFailure && error.kind === 'retryable' && attempts < MAX_ATTEMPTS)
          await jobs.updateOne({ _id: claimed._id, leaseToken: token }, { $set: { state: 'retry', nextAttemptAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** Math.min(attempts - 1, 7))) },
            $inc: { attempts: 1 }, $unset: { leaseToken: '', leaseUntil: '' } }, query);
        else await finish('failed');
        return;
      } finally { clearTimeout(timer); }
      await finish('done');
    } catch {
      options.onFailure();
      if (db && job) await db.collection<Job>('meta_purchase_jobs').updateOne({ _id: job._id, leaseToken: token },
        { $set: { nextAttemptAt: new Date(Date.now() + 15000) }, $unset: { leaseToken: '', leaseUntil: '' } }, query).catch(() => undefined);
    }
  }
  function tick() { if (stopped) return Promise.resolve(); if (!running) running = run().finally(() => { running = undefined; }); return running; }
  const nextDue = async () => { const open = { createdAt: { $gte: enabledAt }, state: { $in: ['pending', 'retry'] } };
    return earliestDue((await getDb()).collection<Job>('meta_purchase_jobs'), [{ filter: open, field: 'nextAttemptAt' }, { filter: open, field: 'leaseUntil' }]); };
  const loop = wakeLoop(tick, { fastMs: interval, slowMs: 120000, wake: options.wake, nextDue });
  return { tick, async stop() { stopped = true; loop.stop(); await running; } };
}
