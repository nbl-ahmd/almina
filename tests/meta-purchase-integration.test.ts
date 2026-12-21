import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { ObjectId, type Document, type MongoClient } from 'mongodb';
import { MetaFailure, metaPurchaseWorker } from '../apps/api/src/modules/notifications/meta-purchase';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');

async function fixture() {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const require = createRequire(new URL('../backend/package.json', import.meta.url));
  const Native = require('mongodb').MongoClient as typeof MongoClient;
  const client = await new Native(uri!).connect(), db = client.db('almina_meta_' + randomUUID().replaceAll('-', ''));
  const workers: { stop(): Promise<void> }[] = [];
  return { client, db, workers, async close() { for (const worker of workers) await worker.stop(); await db.dropDatabase(); await client.close(); } };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const sent: Document[] = [];
async function start(f: Fixture, behaviour: (event: Document) => Promise<void> = async () => undefined) {
  sent.length = 0;
  const worker = await metaPurchaseWorker(() => f.db, { origin: 'https://shop.example.invalid', onFailure: () => {}, intervalMs: 60000,
    send: async events => { for (const event of events) { sent.push(event as Document); await behaviour(event as Document); } } });
  f.workers.push(worker); return worker;
}
async function seed(f: Fixture, order: Document, job: Document = {}) {
  const orderId = new ObjectId();
  await f.db.collection('orders').insertOne({ _id: orderId, totals: { totalMinor: 2500 }, createdAt: new Date(), payment: { provider: 'cash' }, ...order });
  const _id = `meta:${orderId}`;
  await f.db.collection<Document & { _id: string }>('meta_purchase_jobs').insertOne({ _id, orderId, eventId: randomUUID(), fbp: 'fb.1.1700000000000.1', ip: '203.0.113.9',
    userAgent: 'synthetic-agent', state: 'pending', attempts: 0, createdAt: new Date(Date.now() + 50), expiresAt: new Date(Date.now() + 8 * 86400000), ...job });
  return { orderId, _id };
}
const read = (f: Fixture, id: string) => f.db.collection<Document & { _id: string }>('meta_purchase_jobs').findOne({ _id: id });

test('a cash order is sent once with the stored total, then its address and browser string are removed', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    const worker = await start(f);
    const { _id } = await seed(f, {});
    await worker.tick(); await worker.tick();
    assert.equal(sent.length, 1); assert.deepEqual(sent[0]!.custom_data, { currency: 'AED', value: 25 });
    assert.equal(sent[0]!.user_data.client_ip_address, '203.0.113.9');
    const job = (await read(f, _id))!;
    assert.equal(job.state, 'done'); assert.equal(job.ip, undefined); assert.equal(job.userAgent, undefined); assert.equal(job.fbp, undefined);
    await worker.tick(); assert.equal(sent.length, 1, 'a finished job is never sent again');
  } finally { await f.close(); }
});

test('a card order waits until paid; test-mode, refunded, cancelled and wholesale orders are skipped', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    const worker = await start(f);
    const card = (state: string, extra: Document = {}) => ({ payment: { provider: 'stripe', testMode: false, state, ...extra } });
    const waiting = await seed(f, card('awaiting_payment'));
    await worker.tick();
    assert.equal(sent.length, 0); assert.equal((await read(f, waiting._id))!.state, 'pending'); assert.ok((await read(f, waiting._id))!.nextAttemptAt instanceof Date);
    await f.db.collection('orders').updateOne({ _id: waiting.orderId }, { $set: { 'payment.state': 'paid', 'payment.paidAt': new Date() } });
    await f.db.collection('meta_purchase_jobs').updateOne({ _id: waiting._id as never }, { $unset: { nextAttemptAt: '' } });
    await worker.tick();
    assert.equal(sent.length, 1); assert.equal((await read(f, waiting._id))!.state, 'done');
    const skipped = [await seed(f, card('paid', { testMode: true })), await seed(f, card('paid', { refundRequested: true })), await seed(f, card('refunded')),
      await seed(f, { status: 'cancelled' }), await seed(f, { channel: 'wholesale' }), await seed(f, { totals: { totalMinor: 0 } })];
    for (let i = 0; i < skipped.length + 1; i++) await worker.tick();
    assert.equal(sent.length, 1, 'none of the skipped orders reached Meta');
    for (const { _id } of skipped) { const job = (await read(f, _id))!; assert.equal(job.state, 'skipped'); assert.equal(job.ip, undefined); }
  } finally { await f.close(); }
});

test('orders from before it was switched on are never sent', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    const worker = await start(f);
    const before = await seed(f, {}, { createdAt: new Date(Date.now() - 86400000) });
    const after = await seed(f, {});
    await worker.tick(); await worker.tick();
    assert.equal((await read(f, before._id))!.state, 'pending', 'an earlier job is left alone');
    assert.equal((await read(f, after._id))!.state, 'done'); assert.equal(sent.length, 1);
  } finally { await f.close(); }
});

test('a temporary failure is retried later; a refusal is not; the token is never stored', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    let mode: 'retry' | 'refuse' | 'ok' = 'retry';
    const worker = await start(f, async () => { if (mode === 'retry') throw new MetaFailure('retryable'); if (mode === 'refuse') throw new MetaFailure('rejected'); });
    const a = await seed(f, {});
    await worker.tick();
    let job = (await read(f, a._id))!;
    assert.equal(job.state, 'retry'); assert.equal(job.attempts, 1); assert.ok(job.nextAttemptAt > new Date()); assert.equal(job.ip, '203.0.113.9', 'kept while a retry is still to come');
    await f.db.collection('meta_purchase_jobs').updateOne({ _id: a._id as never }, { $set: { nextAttemptAt: new Date(Date.now() - 1) } });
    mode = 'ok'; await worker.tick();
    job = (await read(f, a._id))!; assert.equal(job.state, 'done'); assert.equal(job.ip, undefined);
    mode = 'refuse';
    const b = await seed(f, {}); await worker.tick();
    job = (await read(f, b._id))!; assert.equal(job.state, 'failed'); assert.equal(job.ip, undefined);
    assert.doesNotMatch(JSON.stringify(await f.db.collection('meta_purchase_jobs').find().toArray()), /access_token|SYNTHETICTOKEN/);
  } finally { await f.close(); }
});
