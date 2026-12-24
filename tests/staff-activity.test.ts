import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import { staffActivity, readStaffActivity, activityRoute } from '../apps/api/src/modules/audit/activity';
import { resultOf } from '../apps/api/src/modules/audit/kinds';
import { createApp } from '../apps/api/src/app';
import { activityProductsSchema, uaeDay, type ActivitySummary } from '@almina/contracts';
import { activityCsv, activityHref, activityParams, productParams, productsCsv, readActivityView, recordedDays } from '../apps/web/src/lib/admin/activity';
import { canAccessAdminRoute, projectAdminResponse, upstreamQuery, usesCommerceApi, type Identity } from '../apps/web/src/lib/admin/policy';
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
  app.post('/api/products', (_req, res) => res.status(201).json({ message: 'ok', product: { _id: new ObjectId('9'.repeat(24)), name: 'Private draft name' } }));
  app.post('/api/products/visibility', (_req, res) => res.json({ results: [{ id: 'a'.repeat(24), ok: true, changed: true }, { id: 'b'.repeat(24), ok: true, changed: false }] }));
  app.post('/api/media/artwork/commit', (_req, res) => res.json({ image: 'x' }));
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
test('a record says which products were added or changed, what changed, and what artwork was for', async () => {
  const database = fakeDatabase(), server = await serve({ [token]: officer }, database);
  try {
    const answer = await server.send('POST', '/api/products', { name: 'Private draft name' }, { cookie });
    assert.equal(((await answer.json()) as { product: { name: string } }).product.name, 'Private draft name'); // The answer itself is untouched.
    await server.send('POST', '/api/products/visibility', { ids: [], live: true }, { cookie });
    await server.send('POST', '/api/media/artwork/commit', { kind: 'banner', name: 'N', link: '/x' }, { cookie });
    await server.send('PUT', '/api/products/' + 'd'.repeat(24), { price: 25, description: 'long private text' }, { cookie });
    const [added, bulk, artwork, edited] = database.written;
    assert.equal(added!.targetId, '9'.repeat(24)); assert.ok(!JSON.stringify(added).includes('Private draft name'));
    assert.deepEqual([bulk!.targetIds, bulk!.targetId, bulk!.live], [['a'.repeat(24)], null, true]);
    assert.deepEqual([artwork!.area, artwork!.artwork, artwork!.action], ['banners', 'banners', 'Published a banner']);
    assert.deepEqual([edited!.changes, edited!.changed], [[], ['description']]); assert.ok(!JSON.stringify(edited).includes('long private text'));
  } finally { server.close(); }
});
test('bulk results count what changed, not what was asked', () => {
  const a = 'a'.repeat(24), b = 'b'.repeat(24);
  assert.deepEqual(resultOf('POST /products/enrichment/apply', { changes: [{ id: a, field: 'brand' }, { id: a, field: 'gtin' }, { id: b, field: 'brand' }] }, { skipped: [{ id: a, field: 'gtin' }, { id: b, field: 'brand' }] }), { targetIds: [a] });
  assert.deepEqual(resultOf('POST /taxonomy/move', {}, { dryRun: true, results: [{ id: a, changed: true }] }), { dryRun: true });
  assert.deepEqual(resultOf('POST /catalog-import/commit', {}, { processed: 200, created: 90, updated: 10 }), { items: 100 });
  assert.deepEqual(resultOf('POST /recovery/commit', {}, { created: 5, replayed: true }), { items: 0 });
  assert.deepEqual(resultOf('POST /products', {}, null), {}); assert.deepEqual(resultOf('POST /products/type', {}, 'nonsense'), {});
});
test('only owners reach the counts and entries, on the API and through the website', async () => {
  const paths = ['activity', 'activity/summary', 'activity/entries', 'activity/products'];
  const user = { id: officer.id, username: 'office-1', name: 'Omar', role: 'admin', cities: [] } as unknown as Identity;
  for (const path of paths) {
    assert.equal(usesCommerceApi(path), true);
    assert.equal(canAccessAdminRoute({ ...user, owner: true }, 'GET', path), true);
    for (const other of [user, { ...user, owner: false }, { ...user, role: 'user', owner: true }, { ...user, accountType: 'branch', owner: false }] as Identity[]) assert.equal(canAccessAdminRoute(other, 'GET', path), false, path);
    assert.equal(canAccessAdminRoute({ ...user, owner: true }, 'POST', path), false);
  }
  const user2 = { _id: new ObjectId(officer.id), username: 'office-1', name: 'Omar', role: 'admin', cities: [], password: 'x' };
  const read: string[] = [];
  const db = { collection: (name: string) => { read.push(name); return { findOne: async () => name === 'api_sessions' ? { userId: user2._id, expiresAt: new Date(Date.now() + 1e6), passwordFingerprint: createHash('sha256').update('x').digest('hex') } : user2 }; } } as unknown as Db;
  const app = createApp({ getDb: async () => db, database: { mode: 'enabled', checkReadiness: async () => true }, logger: { log() {} }, webOrigins: ['http://localhost'], development: true, trustProxy: [], draining: () => false } as unknown as Parameters<typeof createApp>[0]);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/admin/`;
  try {
    for (const owners of [undefined, 'a'.repeat(24)]) {
      if (owners) process.env.OWNER_STAFF_IDS = owners;
      for (const path of paths) {
        const query = path === 'activity' ? '' : '?from=2026-12-20&to=2026-12-20';
        assert.equal((await fetch(base + path + query, { headers: { cookie: 'almina_session=' + token } })).status, 403, path);
        assert.equal((await fetch(base + path + query)).status, 401, path);
      }
    }
    assert.ok(!read.includes('staff_activity'));
  } finally { delete process.env.OWNER_STAFF_IDS; server.close(); }
});
test('the page address chooses UAE days, keeps old links and never fails on a bad value', () => {
  const lateEvening = Date.parse('2026-12-23T20:30:00Z'); // Already 24 December in the UAE.
  assert.equal(uaeDay(lateEvening), '2026-12-24');
  const range = (query: Record<string, unknown>) => { const view = readActivityView(query, lateEvening); return [view.period, view.from, view.to]; };
  assert.deepEqual(range({}), ['7', '2026-12-18', '2026-12-24']); assert.deepEqual(range({ period: 'today' }), ['today', '2026-12-24', '2026-12-24']);
  assert.deepEqual(range({ period: 'yesterday' }), ['yesterday', '2026-12-23', '2026-12-23']); assert.deepEqual(range({ days: '30' }), ['30', '2026-11-25', '2026-12-24']);
  assert.deepEqual(range({ period: 'month' }), ['month', '2026-12-01', '2026-12-24']); assert.deepEqual(range({ period: 'last-month' }), ['last-month', '2026-11-01', '2026-11-30']);
  assert.deepEqual([readActivityView({ period: 'last-month' }, Date.parse('2027-02-28T21:00:00Z'))].map(view => [view.from, view.to]), [['2027-02-01', '2027-02-28']]); // 1 March in the UAE.
  const waiting = readActivityView({ period: 'month', show: 'waiting', more: '1' }, lateEvening);
  assert.equal(activityHref(waiting, { more: true }, '#products'), '/admin/activity?period=month&show=waiting&more=1#products'); assert.equal(activityHref(waiting), '/admin/activity?period=month&show=waiting');
  assert.equal(upstreamQuery('activity/products', productParams(waiting)), 'from=2026-12-01&to=2026-12-24&show=waiting&limit=500'); assert.throws(() => upstreamQuery('activity/products', new URLSearchParams('from=2026-12-01&to=2026-12-02&limit=9999')));
  assert.deepEqual(range({ period: 'day', day: '2026-12-01' }), ['day', '2026-12-01', '2026-12-01']);
  for (const bad of [{ period: 'day', day: '2026-02-30' }, { period: 'day', day: '2027-01-01' }, { period: 'nope' }, { period: ['7', '30'] }, { actor: '<x>', area: 'secrets', kind: 'x' }]) assert.equal(range(bad)[0], '7');
  const view = readActivityView({ period: 'day', day: '2026-12-01', actor: officer.id, kind: 'edited', before: 'f'.repeat(24) }, lateEvening);
  assert.equal(activityHref(view, { area: 'products' }), `/admin/activity?period=day&day=2026-12-01&actor=${officer.id}&area=products&kind=edited`);
  assert.equal(upstreamQuery('activity/summary', activityParams(view)), `from=2026-12-01&to=2026-12-01&actor=${officer.id}`);
  assert.equal(new URLSearchParams(upstreamQuery('activity/entries', activityParams(view, true))).get('before'), 'f'.repeat(24));
  assert.throws(() => upstreamQuery('activity/summary', new URLSearchParams('from=2026-12-01')));
});
test('answers tolerate fields added later, and the export is safe to open and holds no identifiers', () => {
  const at = '2026-12-20T08:00:00.000Z', person = { id: officer.id, name: '=HYPERLINK("x")', counts: { added: 2, live: 1, liveNow: 1, liveImported: 0, liveAgain: 0, waiting: 0 }, firstAt: at, lastAt: at };
  const data = { from: '2026-12-19', to: '2026-12-20', recordedSince: at, totals: { added: 2, somethingNew: 1 }, people: [{ ...person, activeDays: 1 }], days: [{ day: '2026-12-19', counts: {}, people: [] }, { day: '2026-12-20', counts: { added: 2 }, people: [person] }], staff: [], later: true };
  const summary = projectAdminResponse('activity/summary', { data, requestId: crypto.randomUUID() }) as ActivitySummary;
  assert.equal(summary.totals.added, 2); assert.equal(summary.totals.edited, 0); assert.deepEqual(recordedDays(summary).map(day => day.day), ['2026-12-20']);
  const [head, line, ...rest] = activityCsv(summary).split('\r\n');
  assert.equal(rest.length, 0); assert.ok(line!.startsWith(`"2026-12-20","'=HYPERLINK(""x"")",1,1,0,0,2,0,0,`)); assert.ok(line!.endsWith('"12:00","12:00"'));
  const cells = (row: string) => row.replace(/"(?:[^"]|"")*"/g, 'x').split(',').length;
  assert.equal(summary.totals.live, undefined); // An older API: unknown, never shown as zero.
  const products = activityProductsSchema.parse({ total: 1, items: [{ id: officer.id, code: 'PD1', name: '=1+1', state: 'live', added: null, live: { at, by: 'Omar' } }] });
  assert.equal(productsCsv(products).split('\r\n')[1], `"PD1","'=1+1","2026-12-20","12:00","Omar","","","","no","Live"`);
  assert.deepEqual([cells(head!), cells(line!)], [31, 31]); assert.ok(!line!.includes(officer.id));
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
