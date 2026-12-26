import { randomBytes } from 'node:crypto';
import type { Db, Document } from 'mongodb';
import { marketingAutomationsSchema, type MarketingAutomations } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { emailHash } from '../notifications/provider.js';
import { customerOrderFilter } from '../growth/ownership.js';
import { placed } from '../growth/customer-list.js';
import { marketingConnections } from './delivery.js';

type Row = Document & { _id: string };
const day = 86400000, read = { maxTimeMS: 5000 };
/** At most this many new emails are queued per run, and an automatic email waits a week after any other campaign email. */
const perRun = 20, quietDays = 7;
const settings = (db: Db) => db.collection<Row>('growth_settings');

export async function readAutomations(db: Db): Promise<MarketingAutomations> {
  const row = await settings(db).findOne({ _id: 'marketing-automations' }, read);
  return marketingAutomationsSchema.parse(row ? { revision: row.revision, welcome: row.welcome, winback: row.winback } : {});
}
export async function saveAutomations(db: Db, raw: unknown, actor: string, now = new Date()) {
  const parsed = marketingAutomationsSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const { revision, welcome, winback } = parsed.data, before = await readAutomations(db);
  if (before.revision !== revision) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
  for (const item of [welcome, winback]) if (item.enabled && !await db.collection<Row>('marketing_templates').findOne({ _id: item.templateId! }, { ...read, projection: { _id: 1 } })) throw new HttpError(400, 'INVALID_REQUEST');
  try {
    // Remembering when the welcome was switched on keeps it from writing to everyone who joined earlier.
    const saved = await settings(db).updateOne({ _id: 'marketing-automations', revision }, { $set: { revision: revision + 1, welcome, winback, actor, updatedAt: now, ...(welcome.enabled && !before.welcome.enabled ? { welcomeSince: now } : {}) } }, { upsert: revision === 0, ...read });
    if (!saved.matchedCount && !saved.upsertedCount) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
  } catch (error) { if (error && typeof error === 'object' && 'code' in error && error.code === 11000) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT'); throw error; }
  return readAutomations(db);
}

/** Queues due emails into the ordinary campaign queue, whose worker checks permission and unsubscribes again before each send. */
export async function runAutomations(db: Db, now = new Date()): Promise<number> {
  const provider = marketingConnections().providers.find(row => row.configured)?.id;
  if (!provider) return 0;
  const policy = await readAutomations(db), since = (await settings(db).findOne({ _id: 'marketing-automations' }, read))?.welcomeSince as Date | undefined;
  const customers = db.collection('customers'), jobs = db.collection<Row>('marketing_jobs');
  const wanted = { marketingEmail: true, disabled: { $ne: true } }, fields = { ...read, projection: { email: 1, createdAt: 1 } };
  let queued = 0;
  async function queue(kind: 'welcome' | 'winback', templateId: string, email: string, once: string) {
    const hash = emailHash(email), id = `auto:${kind}:${once}`;
    if (queued >= perRun || await jobs.findOne({ $or: [{ _id: id }, { emailHash: hash, state: { $ne: 'skipped' }, createdAt: { $gte: new Date(now.getTime() - quietDays * day) } }] }, { ...read, projection: { _id: 1 } })) return;
    const template = await db.collection<Row>('marketing_templates').findOne({ _id: templateId }, read);
    if (!template) return;
    const campaignId = `auto-${kind}-${templateId}-${template.revision}`, campaigns = db.collection<Row>('marketing_campaigns');
    await campaigns.updateOne({ _id: campaignId }, { $setOnInsert: { templateId, templateRevision: template.revision, subject: template.subject, html: template.html, provider, actor: 'automation', automation: kind, test: false, count: 0, createdAt: now } }, { upsert: true, ...read });
    const added = await jobs.updateOne({ _id: id }, { $setOnInsert: { campaignId, provider, to: email, emailHash: hash, source: 'customers', state: 'queued', createdAt: now, unsubscribeToken: randomBytes(32).toString('base64url') } }, { upsert: true, ...read });
    if (added.upsertedCount) { queued++; await campaigns.updateOne({ _id: campaignId }, { $inc: { count: 1 } }, read); }
  }
  if (policy.welcome.enabled && policy.welcome.templateId && since) {
    const joined = { $gte: new Date(Math.max(since.getTime(), now.getTime() - 7 * day)), $lte: new Date(now.getTime() - 3600000) };
    for (const row of await customers.find({ ...wanted, marketingEmailUpdatedAt: joined }, fields).sort({ marketingEmailUpdatedAt: 1 }).limit(200).toArray())
      if (typeof row.email === 'string') await queue('welcome', policy.welcome.templateId, row.email, emailHash(row.email));
  }
  if (policy.winback.enabled && policy.winback.templateId) {
    const quiet = new Date(now.getTime() - policy.winback.days * day), tooOld = new Date(now.getTime() - (policy.winback.days + 120) * day);
    for (const row of await customers.find(wanted, fields).sort({ _id: 1 }).limit(2000).toArray()) {
      if (queued >= perRun) break;
      if (typeof row.email !== 'string') continue;
      const last = await db.collection('orders').findOne({ ...customerOrderFilter(row.email), ...placed }, { ...read, sort: { _id: -1 }, projection: { createdAt: 1 } });
      // Once per last order: a customer who still does not come back is not written to again.
      if (last?.createdAt instanceof Date && last.createdAt <= quiet && last.createdAt > tooOld) await queue('winback', policy.winback.templateId, row.email, `${emailHash(row.email)}:${last._id}`);
    }
  }
  return queued;
}

/** A few checks a day are enough, and an idle database is left alone in between. */
export function marketingAutomationWorker(getDb: () => Promise<Db>, options: { intervalMs?: number; firstMs?: number; onFailure?: () => void } = {}) {
  let stopped = false, running: Promise<unknown> | undefined;
  const tick = () => { if (stopped || running || !marketingConnections().enabled) return; running = getDb().then(db => runAutomations(db)).catch(() => options.onFailure?.()).finally(() => { running = undefined; }); };
  const first = setTimeout(tick, options.firstMs ?? 120000), timer = setInterval(tick, options.intervalMs ?? 6 * 3600000);
  first.unref(); timer.unref();
  return { async stop() { stopped = true; clearTimeout(first); clearInterval(timer); await running; } };
}
