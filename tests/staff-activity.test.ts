import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import { staffActivity, readStaffActivity, activityRoute } from '../apps/api/src/modules/audit/activity';
import { assertOwnerWhenConfigured, ownerIds, isOwner } from '../apps/api/src/modules/auth/owners';
import { createSessionService } from '../apps/api/src/modules/auth/sessions';
import { provisionStaff, deactivateStaff } from '../apps/api/src/modules/auth/administration';

const token = 'a'.repeat(43), cookie = '__Host-almina_session=' + token;
const pharmacist = { id: 'b'.repeat(24), username: 'pharmacist-1', name: 'Amal', role: 'user' as const, cities: [] };
const officer = { id: 'c'.repeat(24), username: 'office-1', name: 'Omar', role: 'admin' as const, cities: [] };
type Row = Record<string, unknown>;
function fakeDatabase(options: { failInsert?: boolean } = {}) {
  const product: Row = { _id: new ObjectId('d'.repeat(24)), price: 25, salePrice: 20, sale: true, stock: 4, disabled: false, name: 'Synthetic' };
  const written: Row[] = [];
  const db = { collection: (name: string) => ({
    findOne: async (filter: Row) => name === 'products' ? { ...product } : name === 'users' && filter.username === 'office-1' ? { _id: new ObjectId(officer.id), name: 'Omar', role: 'admin' } : null,
    insertOne: async (row: Row) => { if (options.failInsert) throw new Error('database unavailable'); written.push(row); },
  }) } as unknown as Db;
  return { db, product, written };
}
async function serve(who: Record<string, typeof officer | typeof pharmacist>, database = fakeDatabase()) {
  const warnings: string[] = [];
  const app = express();
  app.use(express.json());
  app.use(staffActivity({ auth: { authenticate: async value => { const found = value ? who[value] : undefined; if (!found) throw new Error('no'); return found; } }, getDb: async () => database.db,
    logger: { log: (_level, event) => { warnings.push(event); } } }));
  app.put('/api/products/:id', (req, res) => { Object.assign(database.product, req.body); res.json({ ok: true }); });
  app.post('/api/auth/signup', (_req, res) => res.json({ message: 'ok' }));
  app.post('/api/auth/login', (req, res) => res.status(req.headers['x-fail'] ? 401 : 200).json({}));
  app.post('/api/checkout', (_req, res) => res.json({ ok: true }));
  app.put('/api/orders/:id', (_req, res) => res.json({ ok: true }));
  app.post('/api/orders/subscribe', (_req, res) => res.json({ ok: true }));
  app.get('/api/products/:id', (_req, res) => res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const send = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    await new Promise(resolve => setTimeout(resolve, 60)); return response;
  };
  return { send, warnings, close: () => server.close() };
}

test('routes are recorded without ids', () => {
  assert.equal(activityRoute('/api/products/' + 'd'.repeat(24) + '?x=1'), '/products/:id');
  assert.equal(activityRoute('/api/v1/admin/orders/' + 'd'.repeat(24) + '/confirm'), '/orders/:id/confirm');
});
test('a product edit records who made it and the price change; reads and customers are not recorded', async () => {
  const database = fakeDatabase(), server = await serve({ [token]: officer }, database);
  try {
    assert.equal((await server.send('PUT', '/api/products/' + 'd'.repeat(24), { price: 30, name: 'Synthetic', description: 'long text' }, { cookie })).status, 200);
    assert.equal(database.written.length, 1);
    const row = database.written[0]!;
    assert.equal(String(row.actorId), officer.id); assert.equal(row.actorName, 'Omar'); assert.equal(row.action, 'Edited a product'); assert.equal(row.area, 'products');
    assert.equal(row.targetId, 'd'.repeat(24)); assert.deepEqual(row.changes, [{ field: 'price', from: 25, to: 30 }]);
    assert.ok((row.fields as string[]).includes('description')); assert.ok(!JSON.stringify(row).includes('long text'));
    await server.send('GET', '/api/products/' + 'd'.repeat(24), undefined, { cookie });
    await server.send('POST', '/api/checkout', { items: [] });                                  // a customer: no staff session
    await server.send('PUT', '/api/products/' + 'd'.repeat(24), { price: 1 }, { cookie: '__Host-almina_session=' + 'z'.repeat(43) }); // a session nobody holds
    await server.send('POST', '/api/orders/subscribe', {}, { cookie });                         // device noise
    assert.equal(database.written.length, 1);
  } finally { server.close(); }
});
test('a pharmacist moving an order is recorded with the status, and no password reaches any record', async () => {
  const database = fakeDatabase(), server = await serve({ [token]: pharmacist, ['e'.repeat(43)]: officer }, database);
  try {
    await server.send('PUT', '/api/orders/' + 'f'.repeat(24), { status: 'packed' }, { cookie });
    await server.send('POST', '/api/auth/signup', { username: 'new-person', password: 'correct horse battery staple', name: 'New' }, { cookie: '__Host-almina_session=' + 'e'.repeat(43) });
    assert.equal(database.written[0]!.action, 'Moved an order to packed'); assert.equal(database.written[0]!.actorName, 'Amal');
    assert.deepEqual(database.written[0]!.changes, [{ field: 'status', from: null, to: 'packed' }]);
    assert.equal(database.written[1]!.action, 'Created an administrator account');
    assert.ok(!JSON.stringify(database.written).includes('correct horse'));
    assert.ok(!(database.written[1]!.fields as string[]).includes('password'));
  } finally { server.close(); }
});
test('sign-ins are recorded for accounts that exist, never with a password', async () => {
  const database = fakeDatabase(), server = await serve({}, database);
  try {
    await server.send('POST', '/api/auth/login', { username: 'office-1', password: 'secret-value' });
    await server.send('POST', '/api/auth/login', { username: 'nobody-here', password: 'secret-value' });
    await server.send('POST', '/api/auth/login', { username: 'office-1', password: 'wrong' }, { 'x-fail': '1' });
    assert.deepEqual(database.written.map(row => [row.action, row.outcome]), [['Signed in', 'done'], ['Signed in (refused)', 'refused']]);
    assert.ok(!JSON.stringify(database.written).includes('secret-value'));
  } finally { server.close(); }
});
test('a record that cannot be written never fails the change', async () => {
  const server = await serve({ [token]: officer }, fakeDatabase({ failInsert: true }));
  try {
    assert.equal((await server.send('PUT', '/api/products/' + 'd'.repeat(24), { price: 30 }, { cookie })).status, 200);
    assert.deepEqual(server.warnings, ['activity_record_failed']);
  } finally { server.close(); }
});
test('the activity page reads bounded, validated queries', async () => {
  const db = { collection: () => ({ find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }), aggregate: () => ({ toArray: async () => [] }) }) } as unknown as Db;
  assert.deepEqual(await readStaffActivity(db, {}), { items: [], people: [], next: null, days: 7 });
  for (const bad of [{ days: '0' }, { days: '91' }, { limit: '101' }, { actor: 'nope' }, { area: 'secrets' }, { extra: '1' }, { actor: { $ne: '' } }]) await assert.rejects(readStaffActivity(db, bad), { status: 400 });
});

test('owners exist only by account identifier, and change nothing until named', async () => {
  assert.equal(ownerIds({}).size, 0);
  assert.equal(ownerIds({ OWNER_STAFF_IDS: 'not-an-id, ' + 'A'.repeat(24) }).size, 1);
  assert.equal(isOwner('a'.repeat(24), { OWNER_STAFF_IDS: 'A'.repeat(24) }), true);
  assertOwnerWhenConfigured(officer.id, {});                                                     // nobody named: today's access
  assertOwnerWhenConfigured('a'.repeat(24), { OWNER_STAFF_IDS: 'a'.repeat(24) });                 // the owner
  assert.throws(() => assertOwnerWhenConfigured(officer.id, { OWNER_STAFF_IDS: 'a'.repeat(24) }), { status: 403 });
  // The same rule guards the account operations themselves.
  process.env.OWNER_STAFF_IDS = 'a'.repeat(24);
  try {
    const db = { collection() { throw new Error('Unexpected database work'); } } as unknown as Db;
    await assert.rejects(provisionStaff(db, { username: 'x', password: 'long enough password', name: 'X', role: 'admin', cities: [] }, officer.id), { status: 403 });
    await assert.rejects(deactivateStaff(db, 'a'.repeat(24), officer.id), { status: 403 });
    const user = { _id: new ObjectId(officer.id), username: 'office-1', name: 'Omar', role: 'admin', cities: [], password: '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW' };
    const sessions = { collection: (name: string) => ({ findOne: async () => name === 'api_sessions' ? { userId: user._id, expiresAt: new Date(Date.now() + 1e6), passwordFingerprint: createHash('sha256').update(user.password).digest('hex') } : user }) } as unknown as Db;
    assert.equal((await createSessionService(async () => sessions).authenticate(token)).owner, false);
  } finally { delete process.env.OWNER_STAFF_IDS; }
});
