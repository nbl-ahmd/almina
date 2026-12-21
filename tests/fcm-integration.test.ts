import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { ObjectId, type MongoClient, type Db, type Document } from 'mongodb';
import { fcmOrderOutbox } from '../apps/api/src/modules/notifications/fcm-outbox';
import { staffPushOutbox } from '../apps/api/src/modules/notifications/push-outbox';
import { FcmFailure } from '../apps/api/src/modules/notifications/fcm';
import { createECDH, randomBytes } from 'node:crypto';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');

async function fixture() {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const require = createRequire(new URL('../backend/package.json', import.meta.url));
  const NativeClient = require('mongodb').MongoClient as typeof MongoClient;
  const client = await new NativeClient(uri!).connect(), db = client.db('almina_fcm_' + randomUUID().replaceAll('-', ''));
  const workers: { stop(): Promise<void> }[] = [];
  return { client, db, workers, async close() { for (const worker of workers) await worker.stop(); await db.dropDatabase(); await client.close(); } };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const token = (name: string) => `synthetic-token-${name}-` + 'x'.repeat(30);
async function staff(db: Db, name: string, user: Document, devices: { name: string; disabled?: boolean }[]) {
  const _id = new ObjectId();
  await db.collection('users').insertOne({ _id, ...user });
  for (const device of devices) await db.collection('staff_devices').insertOne({ userId: _id, installId: randomUUID(), kind: 'android-fcm', token: token(device.name),
    appVersion: '1.0.0', androidVersion: '17', permissions: {}, lastSeenAt: new Date(), disabled: device.disabled ?? false, createdAt: new Date() });
  return _id;
}
async function order(db: Db, extra: Document = {}, job: Document = {}, jobId = 'confirmation:' + randomUUID()) {
  const orderId = new ObjectId();
  await db.collection('orders').insertOne({ _id: orderId, customer: { city: 'City A', name: 'synthetic-private' }, ...extra });
  await db.collection<Document & { _id: string }>('order_outbox').insertOne({ _id: jobId, orderId, state: 'sent', attempts: 1, createdAt: new Date(Date.now() + 50), ...job });
  return { orderId, jobId };
}
async function start(f: Fixture, send: (token: string, signal: AbortSignal) => Promise<void>) {
  const worker = await fcmOrderOutbox(() => f.db, { send, onFailure: () => {}, intervalMs: 60000 }); f.workers.push(worker); return worker;
}
const sentTo = (calls: string[]) => [...calls].sort();
async function seedStaff(db: Db) {
  const admin = await staff(db, 'admin', { role: 'admin' }, [{ name: 'admin-phone' }, { name: 'admin-old', disabled: true }]);
  const branch = await staff(db, 'branch', { role: 'user', cities: ['City A'] }, [{ name: 'branch-phone' }]);
  await staff(db, 'elsewhere', { role: 'user', cities: ['City B'] }, [{ name: 'other-city-phone' }]);
  await staff(db, 'removed', { role: 'admin', disabled: true }, [{ name: 'disabled-user-phone' }]);
  return { admin, branch };
}

test('a new order alerts each enabled phone of the staff who receive it, once, and leaves Web Push fields alone', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await seedStaff(f.db);
    const calls: string[] = [], worker = await start(f, async value => { calls.push(value); });
    const { jobId } = await order(f.db);
    await worker.tick(); await worker.tick();
    assert.deepEqual(sentTo(calls), sentTo([token('admin-phone'), token('branch-phone')]));
    const job = await f.db.collection('order_outbox').findOne({ _id: jobId as never });
    assert.equal(job!.fcmState, 'done'); assert.equal(job!.pushState, undefined); assert.equal(job!.state, 'sent'); assert.equal(job!.attempts, 1);
    assert.equal(await f.db.collection('staff_device_deliveries').countDocuments({ state: 'accepted' }), 2);
    await worker.tick(); assert.equal(calls.length, 2, 'a finished job is never alerted again');
  } finally { await f.close(); }
});

test('only unconfirmed orders created after activation are alerted, and other kinds of jobs never are', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await seedStaff(f.db);
    await order(f.db, {}, { createdAt: new Date(Date.now() - 3600000) }); // before the feature existed
    const calls: string[] = [], worker = await start(f, async value => { calls.push(value); });
    await order(f.db, { status: 'confirmed' });
    await order(f.db, {}, { kind: 'stock-alert' }); await order(f.db, {}, { kind: 'operational-alert' }); await order(f.db, {}, { kind: 'test-notification' });
    await order(f.db, { payment: { provider: 'stripe', state: 'pending', testMode: false } });
    await worker.tick(); await worker.tick(); await worker.tick(); await worker.tick(); await worker.tick();
    assert.deepEqual(calls, []);
    await order(f.db, { payment: { provider: 'stripe', state: 'paid', testMode: false } });
    await worker.tick(); assert.equal(calls.length, 2);
  } finally { await f.close(); }
});

test('opted-out staff and a store login on another area are not alerted', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    const { admin } = await seedStaff(f.db);
    await f.db.collection('staff_alert_preferences').insertOne({ _id: String(admin) as never, pushOrders: false });
    const calls: string[] = [], worker = await start(f, async value => { calls.push(value); });
    await order(f.db); await worker.tick();
    assert.deepEqual(calls, [token('branch-phone')]);
  } finally { await f.close(); }
});

test('FCM failing never changes the Web Push job: both workers finish their own work', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    const curve = createECDH('prime256v1'); curve.generateKeys();
    const subscription = { endpoint: 'https://fcm.googleapis.com/synthetic', keys: { p256dh: curve.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
    await f.db.collection('users').insertOne({ _id: new ObjectId(), role: 'admin', subscription });
    await staff(f.db, 'admin', { role: 'admin' }, [{ name: 'admin-phone' }]);
    const webSent: string[] = [];
    const push = await staffPushOutbox(() => f.db, { send: async value => { webSent.push(value.endpoint); }, onFailure: () => {}, intervalMs: 60000 }); f.workers.push(push);
    let attempts = 0;
    const fcm = await start(f, async () => { attempts++; throw new Error('provider exploded'); });
    const { jobId } = await order(f.db);
    await fcm.tick(); await push.tick(); await push.tick();
    const job = await f.db.collection('order_outbox').findOne({ _id: jobId as never });
    assert.equal(job!.pushState, 'done'); assert.deepEqual(webSent, [subscription.endpoint]);
    assert.equal(await f.db.collection('staff_push_deliveries').countDocuments({ state: 'accepted' }), 1);
    assert.ok(attempts >= 1); assert.equal(job!.fcmState, 'done', 'an unknown outcome ends the job: it is never sent again');
    assert.equal((await f.db.collection('staff_device_deliveries').findOne())!.state, 'uncertain');
    await fcm.tick(); assert.equal(attempts, 1, 'an unknown outcome is never sent again');
  } finally { await f.close(); }
});

test('an unregistered or rejected token disables only that phone; a rejected request disables nobody', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await seedStaff(f.db);
    const worker = await start(f, async value => {
      if (value === token('admin-phone')) throw new FcmFailure('unregistered');
      if (value === token('branch-phone')) throw new FcmFailure('invalid');
    });
    await order(f.db); await worker.tick(); await worker.tick();
    const rows = await f.db.collection('staff_devices').find({}).toArray();
    const byName = (name: string) => rows.find(row => row.token === token(name))!;
    assert.equal(byName('admin-phone').disabled, true); assert.equal(byName('admin-phone').disabledReason, 'unregistered');
    assert.equal(byName('branch-phone').disabled, false);
    assert.equal(byName('other-city-phone').disabled, false);
    assert.deepEqual((await f.db.collection('staff_device_deliveries').find({ state: 'failed' }).toArray()).map(row => row.failure).sort(), ['invalid', 'unregistered']);
  } finally { await f.close(); }
});

test('a temporary refusal is retried with a delay and a phone that already got the alert is not alerted again', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await seedStaff(f.db);
    const calls: string[] = []; let refuse = 2;
    const worker = await start(f, async value => { calls.push(value); if (value === token('branch-phone') && refuse-- > 0) throw new FcmFailure('retryable'); });
    const { jobId } = await order(f.db);
    await worker.tick();
    let job = await f.db.collection('order_outbox').findOne({ _id: jobId as never });
    assert.equal(job!.fcmState, undefined); assert.ok(job!.fcmNextAttemptAt > new Date()); assert.equal(job!.fcmLeaseToken, undefined);
    await worker.tick(); assert.equal(calls.length, 2, 'not retried before its time');
    for (let round = 0; round < 3; round++) { await f.db.collection('order_outbox').updateOne({ _id: jobId as never }, { $set: { fcmNextAttemptAt: new Date(Date.now() - 1) } }); await worker.tick(); }
    job = await f.db.collection('order_outbox').findOne({ _id: jobId as never });
    assert.equal(job!.fcmState, 'done');
    assert.equal(calls.filter(value => value === token('admin-phone')).length, 1, 'the phone that was reached is never alerted twice');
    assert.equal(calls.filter(value => value === token('branch-phone')).length, 3);
    assert.equal(await f.db.collection('staff_device_deliveries').countDocuments({ state: 'accepted' }), 2);
  } finally { await f.close(); }
});

test('retries stop after a few attempts and a new token is treated as a new phone', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await staff(f.db, 'admin', { role: 'admin' }, [{ name: 'admin-phone' }]);
    let calls = 0;
    const worker = await start(f, async () => { calls++; throw new FcmFailure('retryable'); });
    const { jobId } = await order(f.db);
    for (let round = 0; round < 8; round++) { await f.db.collection('order_outbox').updateOne({ _id: jobId as never }, { $set: { fcmNextAttemptAt: new Date(Date.now() - 1) } }); await worker.tick(); }
    assert.equal(calls, 4); assert.equal((await f.db.collection('order_outbox').findOne({ _id: jobId as never }))!.fcmState, 'done');
    assert.equal((await f.db.collection('staff_device_deliveries').findOne())!.state, 'failed');
  } finally { await f.close(); }
});

test('two workers racing on one order send one alert per phone', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await seedStaff(f.db);
    const calls: string[] = [], send = async (value: string) => { await new Promise(resolve => setTimeout(resolve, 20)); calls.push(value); };
    const a = await start(f, send), b = await start(f, send);
    await order(f.db);
    await Promise.all([a.tick(), b.tick()]); await a.tick(); await b.tick();
    assert.equal(calls.length, 2);
  } finally { await f.close(); }
});

test('a slow provider is cut off at the deadline and counts as unknown', { skip: !uri }, async () => {
  const f = await fixture();
  try {
    await staff(f.db, 'admin', { role: 'admin' }, [{ name: 'admin-phone' }]);
    let aborted = false;
    const worker = await fcmOrderOutbox(() => f.db, { send: (_value, signal) => { signal.addEventListener('abort', () => { aborted = true; }); return new Promise(() => {}); }, onFailure: () => {}, intervalMs: 60000, sendTimeoutMs: 15 });
    f.workers.push(worker);
    await order(f.db); await worker.tick();
    assert.equal((await f.db.collection('staff_device_deliveries').findOne())!.state, 'uncertain');
    assert.ok(aborted);
  } finally { await f.close(); }
});
