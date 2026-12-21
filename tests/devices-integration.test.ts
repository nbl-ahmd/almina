import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { MongoClient, ObjectId, type Db } from 'mongodb';
import type { Staff } from '@almina/contracts';
import { HttpError } from '../apps/api/src/errors';
import { errorHandler } from '../apps/api/src/http/errors';
import { applyIndexes } from '../apps/api/src/database/indexes';
import { installDeviceRoutes } from '../apps/api/src/modules/devices/routes';
import { deactivateStaff } from '../apps/api/src/modules/auth/administration';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');
type Reply = { data: { installId?: string; removed?: boolean; items: { installId: string; userName: string }[] } } | null;
const origin = 'https://admin.example.test';
const permissions = { notifications: true, fullScreen: false, batteryExempt: true, channelSound: true };
const body = (installId: string, token: string, extra: object = {}) => ({ installId, token, appVersion: '1.0.0', androidVersion: '17', model: 'Test phone', permissions, ...extra });
const tokenFor = (n: number | string) => `synthetic-token-${n}-`.padEnd(40, 'x') + ':APA91bSynthetic';

async function fixture(db: Db, env: Record<string, string>, users: Record<string, { id: string; role: 'admin' | 'user'; accountType?: 'branch' }>) {
  const router = express.Router();
  const identity = async (req: express.Request, admin = false) => {
    const who = users[String(req.headers['x-test-user'])];
    if (!who) throw new HttpError(401, 'UNAUTHORIZED');
    if (admin && who.role !== 'admin') throw new HttpError(403, 'FORBIDDEN');
    return { ...who, username: 'u', name: 'N', cities: [] } as unknown as Staff;
  };
  installDeviceRoutes(router, async () => db, [origin], identity, env);
  const app = express(); app.use(express.json({ limit: '16kb' }));
  app.use((req, res, next) => { res.locals.requestId = randomUUID(); next(); });
  app.use('/api/v1', router);
  app.use(errorHandler({ log() {}, error() {}, warn() {} } as never, undefined as never));
  const server: Server = createServer(app); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/admin/devices`;
  const call = async (method: string, suffix: string, user: string | undefined, payload?: unknown, headers: Record<string, string> = { origin, 'x-csrf-protection': '1' }) => {
    const response = await fetch(base + suffix, { method, headers: { ...(payload !== undefined ? { 'content-type': 'application/json' } : {}), ...(user ? { 'x-test-user': user } : {}), ...headers },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}) });
    return { status: response.status, json: await response.json().catch(() => null) as Reply };
  };
  return { call, close: () => new Promise<void>(resolve => server.close(() => resolve())) };
}

test('device registry against a real database: register, refresh, heartbeat, list, cap, ownership, flag off', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_devices_' + randomUUID().replaceAll('-', ''));
  const admin = new ObjectId(), alice = new ObjectId(), bob = new ObjectId(), store = new ObjectId();
  const users = { admin: { id: String(admin), role: 'admin' as const }, alice: { id: String(alice), role: 'user' as const }, bob: { id: String(bob), role: 'user' as const },
    store: { id: String(store), role: 'user' as const, accountType: 'branch' as const } };
  try {
    await applyIndexes(db);
    await db.collection('users').insertMany([{ _id: admin, role: 'admin', name: 'Admin One', username: 'admin1' }, { _id: alice, role: 'user', name: 'Alice', username: 'alice' },
      { _id: bob, role: 'user', name: 'Bob', username: 'bob' }, { _id: store, role: 'user', name: 'Counter', username: 'counter', accountType: 'branch' }]);
    const on = await fixture(db, { ANDROID_APP_ENABLED: 'true' }, users), off = await fixture(db, {}, users);
    try {
      await t.test('flag off: every route is a 404 and nothing is written', async () => {
        const id = randomUUID();
        for (const [method, suffix, payload] of [['POST', '', body(id, tokenFor(1))], ['PUT', '/' + id, { appVersion: '1.0.0', androidVersion: '17', permissions }], ['DELETE', '/' + id, undefined], ['GET', '', undefined]] as const)
          assert.equal((await off.call(method, suffix, 'alice', payload)).status, 404, method);
        assert.equal(await db.collection('staff_devices').countDocuments(), 0);
      });
      await t.test('registration needs a session, the same origin and the CSRF header, and a valid body', async () => {
        const id = randomUUID();
        assert.equal((await on.call('POST', '', undefined, body(id, tokenFor(1)))).status, 401);
        assert.equal((await on.call('POST', '', 'alice', body(id, tokenFor(1)), { origin: 'https://evil.example', 'x-csrf-protection': '1' })).status, 403);
        assert.equal((await on.call('POST', '', 'alice', body(id, tokenFor(1)), { origin })).status, 403);
        assert.equal((await on.call('POST', '', 'alice', body(id, tokenFor(1), { userId: String(bob) }))).status, 400); // The account is never taken from the client.
        assert.equal((await on.call('POST', '', 'alice', { installId: id })).status, 400);
        assert.equal((await on.call('POST', '?x=1', 'alice', body(id, tokenFor(1)))).status, 400);
        assert.equal(await db.collection('staff_devices').countDocuments(), 0);
      });
      const first = randomUUID();
      await t.test('register stores the session user, refresh updates in place, and the response never has the token', async () => {
        const created = await on.call('POST', '', 'alice', body(first, tokenFor(1)));
        assert.equal(created.status, 200); assert.equal(created.json!.data.installId, first); assert.equal(JSON.stringify(created.json).includes('synthetic-token'), false);
        const refreshed = await on.call('POST', '', 'alice', body(first, tokenFor(2), { appVersion: '1.0.1' }));
        assert.equal(refreshed.status, 200);
        const rows = await db.collection('staff_devices').find({}).toArray();
        assert.equal(rows.length, 1); assert.equal(String(rows[0]!.userId), String(alice)); assert.equal(rows[0]!.appVersion, '1.0.1'); assert.equal(rows[0]!.token, tokenFor(2)); assert.equal(rows[0]!.disabled, false);
        assert.ok(rows[0]!.createdAt instanceof Date);
      });
      await t.test('the same token under a new install replaces the stale record', async () => {
        const reinstall = randomUUID();
        assert.equal((await on.call('POST', '', 'alice', body(reinstall, tokenFor(2)))).status, 200);
        const rows = await db.collection('staff_devices').find({}).toArray();
        assert.deepEqual(rows.map(row => row.installId), [reinstall]);
        await on.call('DELETE', '/' + reinstall, 'alice');
        assert.equal(await db.collection('staff_devices').countDocuments(), 0);
      });
      await t.test('heartbeat updates health, only for the owner, and a changed token re-enables a disabled device', async () => {
        const id = randomUUID();
        await on.call('POST', '', 'alice', body(id, tokenFor(10)));
        const beat = { appVersion: '1.0.2', androidVersion: '17', permissions: { ...permissions, notifications: false } };
        assert.equal((await on.call('PUT', '/' + id, 'alice', beat)).status, 200);
        assert.equal((await db.collection('staff_devices').findOne({ installId: id }))!.permissions.notifications, false);
        assert.equal((await on.call('PUT', '/' + id, 'bob', beat)).status, 404); // Another account's phone looks absent.
        assert.equal((await on.call('PUT', '/' + randomUUID(), 'alice', beat)).status, 404);
        assert.equal((await on.call('PUT', '/not-a-uuid', 'alice', beat)).status, 400);
        await db.collection('staff_devices').updateOne({ installId: id }, { $set: { disabled: true } });
        await on.call('PUT', '/' + id, 'alice', beat);
        assert.equal((await db.collection('staff_devices').findOne({ installId: id }))!.disabled, true); // Same token: stays disabled.
        await on.call('PUT', '/' + id, 'alice', { ...beat, token: tokenFor(11) });
        const row = (await db.collection('staff_devices').findOne({ installId: id }))!; assert.equal(row.disabled, false); assert.equal(row.token, tokenFor(11));
        assert.equal((await on.call('DELETE', '/' + id, 'bob')).json!.data.removed, false); // Cannot remove someone else's phone.
        assert.equal(await db.collection('staff_devices').countDocuments({ installId: id }), 1);
        assert.equal((await on.call('DELETE', '/' + id, 'alice')).json!.data.removed, true);
        assert.equal((await on.call('DELETE', '/' + id, 'alice')).json!.data.removed, false); // Idempotent.
      });
      await t.test('an account keeps its 15 newest phones', async () => {
        const ids = Array.from({ length: 17 }, () => randomUUID());
        for (const [index, id] of ids.entries()) { assert.equal((await on.call('POST', '', 'bob', body(id, tokenFor('cap' + index)))).status, 200); await new Promise(resolve => setTimeout(resolve, 5)); }
        const kept = (await db.collection('staff_devices').find({ userId: bob }).toArray()).map(row => row.installId).sort();
        assert.equal(kept.length, 15); assert.deepEqual(kept, ids.slice(2).sort());
      });
      await t.test('a store login can register; listing is for administrators and carries no token', async () => {
        const id = randomUUID();
        assert.equal((await on.call('POST', '', 'store', body(id, tokenFor('store')))).status, 200);
        assert.equal((await on.call('GET', '', 'alice')).status, 403);
        const listed = await on.call('GET', '', 'admin');
        assert.equal(listed.status, 200); assert.ok(listed.json!.data.items.length >= 16);
        assert.equal(JSON.stringify(listed.json).includes('synthetic-token'), false); assert.equal(JSON.stringify(listed.json).includes('token'), false);
        assert.equal(listed.json!.data.items.find(item => item.installId === id)?.userName, 'Counter');
        assert.equal((await on.call('GET', '?limit=5', 'admin')).status, 400);
      });
      await t.test('deactivating an account disables its phones, only with the flag on', async () => {
        const target = new ObjectId(), id = randomUUID();
        await db.collection('users').insertOne({ _id: target, role: 'user', name: 'Leaver', username: 'leaver' });
        users['leaver' as keyof typeof users] = { id: String(target), role: 'user' } as never;
        await on.call('POST', '', 'leaver', body(id, tokenFor('leaver')));
        process.env.ANDROID_APP_ENABLED = 'false';
        await db.collection('users').insertOne({ _id: admin, role: 'admin', name: 'x', username: 'x' }).catch(() => undefined);
        await deactivateStaff(db, String(target), String(admin));
        assert.equal((await db.collection('staff_devices').findOne({ installId: id }))!.disabled, false); // Flag off: untouched.
        await db.collection('users').updateOne({ _id: target }, { $unset: { disabled: 1 } });
        process.env.ANDROID_APP_ENABLED = 'true';
        await deactivateStaff(db, String(target), String(admin));
        assert.equal((await db.collection('staff_devices').findOne({ installId: id }))!.disabled, true);
        assert.equal((await db.collection('users').findOne({ _id: target }))!.disabled, true);
      });
    } finally { delete process.env.ANDROID_APP_ENABLED; await on.close(); await off.close(); }
  } finally { await db.dropDatabase(); await client.close(); }
});
