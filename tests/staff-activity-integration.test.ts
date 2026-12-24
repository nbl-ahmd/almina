import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { MongoClient, ObjectId } from 'mongodb';
import { staffActivityPageSchema } from '@almina/contracts';
import { readStaffActivity, staffActivity } from '../apps/api/src/modules/audit/activity';
import { readActivityProducts } from '../apps/api/src/modules/audit/live';
import { createCatalogProduct, createLegacyCatalogBatch } from '../apps/api/src/modules/catalog/creation';
import { setProductsVisibility, toggleCatalogVisibility } from '../apps/api/src/modules/media/metadata';
import { archiveEntity } from '../apps/api/src/modules/media/retention';
import { readActivityEntries, readActivitySummary } from '../apps/api/src/modules/audit/summary';
import { indexPlan } from '../apps/api/src/database/indexes';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');

test('the activity page reads from a real database, with and without rows', { skip: !uri }, async () => {
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_activity_test_' + randomUUID().replaceAll('-', ''));
  try {
    assert.deepEqual(await readStaffActivity(db, { days: '7', limit: '50' }), { items: [], people: [], next: null, days: 7 });
    const actor = new ObjectId(), at = new Date();
    await db.collection('staff_activity').insertMany([
      { at, actorId: actor, actorName: 'Shafi', actorUsername: 'shafi', actorRole: 'admin', storeAccount: false, method: 'POST', route: '/auth/login', area: 'accounts', action: 'Signed in',
        targetId: null, status: 200, outcome: 'done', fields: [], changes: [], requestId: null, expiresAt: new Date(at.getTime() + 1e9) },
      { at, actorId: actor, actorName: 'Shafi', actorUsername: 'shafi', actorRole: 'admin', storeAccount: false, method: 'PUT', route: '/products/:id', area: 'products', action: 'Edited a product',
        targetId: 'd'.repeat(24), status: 200, outcome: 'done', fields: ['price'], changes: [{ field: 'price', from: 25, to: 30 }], requestId: 'abc', expiresAt: new Date(at.getTime() + 1e9) },
    ]);
    const page = await readStaffActivity(db, { days: '7', limit: '50' });
    assert.equal(page.items.length, 2); assert.equal(page.people[0]?.count, 1);
  } finally { await db.dropDatabase(); await client.close(); }
});

const hex = (letter: string) => letter.repeat(24);
const shafi = new ObjectId(hex('1')), omar = new ObjectId(hex('2'));
const names = new Map([[String(shafi), 'Shafi'], [String(omar), 'Omar']]);
const areas: Record<string, string> = { products: 'products', media: 'products', batch: 'products', 'catalog-import': 'products', orders: 'orders', taxonomy: 'categories', category: 'categories', banners: 'banners', auth: 'accounts' };
/** A record as written before counts existed, unless `more` adds the newer fields. */
function row(at: string, actor: ObjectId, request: string, targetId: string | null = null, more: Record<string, unknown> = {}) {
  const [method, route] = request.split(' ') as [string, string];
  return { at: new Date(at), actorId: actor, actorName: names.get(String(actor)), actorUsername: 'x', actorRole: 'admin', storeAccount: false, method, route, area: areas[route.split('/')[1]!] ?? 'settings',
    action: 'Stored text', targetId, status: 200, outcome: 'done', fields: [], changes: [], requestId: null, expiresAt: new Date(Date.now() + 1e10), ...more };
}
type Db = ReturnType<MongoClient['db']>;
/** A product as the shop stores it: the product, its opening stock entry, and one audit row per publish or hide. */
async function product(db: Db, letter: string, options: { created: string; by?: ObjectId; steps?: [at: string, by: ObjectId, live: boolean, before?: boolean][]; fields?: Record<string, unknown> }) {
  const createdAt = new Date(options.created), _id = new ObjectId(Math.floor(Number(createdAt) / 1000).toString(16).padStart(8, '0') + letter.repeat(16));
  let live = true;
  for (const [at, by, to, before = live] of options.steps ?? []) {
    const time = new Date(at);
    await db.collection('catalog_audit').insertOne({ _id: new ObjectId(Math.floor(Number(time) / 1000).toString(16).padStart(8, '0') + new ObjectId().toHexString().slice(8)), entityId: _id, collection: 'products', actor: String(by),
      before: { disabled: !before, published: before }, after: { disabled: !to, published: to }, createdAt: time });
    live = to;
  }
  await db.collection('products').insertOne({ _id, name: `Product ${letter}`, product_id: `PD-${letter}`, createdAt, disabled: !live, published: live, ...options.fields });
  if (options.by) await db.collection('inventory_adjustments').insertOne({ productId: _id, actor: String(options.by), reason: 'Initial catalog stock', createdAt });
  return String(_id);
}
async function withLog(rows: Record<string, unknown>[], run: (db: ReturnType<MongoClient['db']>) => Promise<void>) {
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_activity_test_' + randomUUID().replaceAll('-', ''));
  try { await db.collection('staff_activity').createIndexes([...indexPlan.staff_activity!]); await Promise.all(['catalog_audit', 'catalog_import_changes', 'inventory_adjustments'].map(name => db.collection(name).createIndexes([...indexPlan[name]!]))); await db.collection('staff_activity').insertMany(rows); await run(db); }
  finally { await db.dropDatabase(); await client.close(); }
}

test('days end at midnight in the UAE, and every day of the period is listed', { skip: !uri }, () => withLog([
  row('2026-12-19T19:59:59.999Z', shafi, 'POST /products'), // 19 Dec, 23:59 in the UAE: outside
  row('2026-12-19T20:00:00.000Z', shafi, 'POST /products'), // 20 Dec, 00:00
  row('2026-12-20T19:59:59.999Z', shafi, 'POST /products'), // 20 Dec, 23:59
  row('2026-12-20T20:00:00.000Z', omar, 'POST /products'),  // 21 Dec, 00:00
  row('2026-12-22T20:00:00.000Z', omar, 'POST /products'),  // 23 Dec: outside
], async db => {
  for (const [letter, created, by] of [['a', '2026-12-19T19:59:59.999Z', shafi], ['b', '2026-12-19T20:00:00.000Z', shafi], ['c', '2026-12-20T19:59:59.999Z', shafi], ['d', '2026-12-20T20:00:00.000Z', omar], ['e', '2026-12-22T20:00:00.000Z', omar]] as const) await product(db, letter, { created, by });
  const summary = await readActivitySummary(db, { from: '2026-12-20', to: '2026-12-22' });
  assert.deepEqual(summary.days.map(day => [day.day, day.counts.added]), [['2026-12-20', 2], ['2026-12-21', 1], ['2026-12-22', 0]]);
  assert.deepEqual(summary.days.map(day => day.people.map(person => person.name)), [['Shafi'], ['Omar'], []]);
  assert.equal(summary.totals.added, 3); assert.equal(summary.recordedSince, '2026-12-19T19:59:59.999Z');
  const entries = await readActivityEntries(db, { from: '2026-12-20', to: '2026-12-20' });
  assert.equal(entries.items.length, 2);
}));

test('different products are counted once however often they are saved, per day, person and period', { skip: !uri }, () => withLog([
  ...['08:00', '09:00', '10:00'].map(time => row(`2026-12-20T${time}:00Z`, shafi, 'PUT /products/:id', hex('a'))),
  row('2026-12-20T11:00:00Z', shafi, 'PUT /products/:id', hex('b')),
  row('2026-12-21T08:00:00Z', shafi, 'PUT /products/:id', hex('a')),
  row('2026-12-21T08:30:00Z', omar, 'PUT /products/:id', hex('a')),
  row('2026-12-21T09:00:00Z', omar, 'POST /products/type', null, { targetIds: [hex('a'), hex('c')] }),
], async db => {
  const summary = await readActivitySummary(db, { from: '2026-12-20', to: '2026-12-21' });
  const [first, second] = summary.days, one = summary.people.find(person => person.name === 'Shafi')!, two = summary.people.find(person => person.name === 'Omar')!;
  assert.deepEqual([first!.counts.edited, first!.counts.editSaves], [2, 4]);
  assert.deepEqual([second!.counts.edited, second!.counts.editSaves], [2, 3]);
  assert.deepEqual([one.counts.edited, one.counts.editSaves, one.activeDays], [2, 5, 2]); // Product a on two days is one product.
  assert.deepEqual([two.counts.edited, two.counts.editSaves, two.activeDays], [2, 2, 1]);
  assert.deepEqual([summary.totals.edited, summary.totals.editSaves, summary.totals.products], [3, 7, 3]);
}));

test('adding a product with photos and publishing it is one product added, not an edit; upload preparation is not work', { skip: !uri }, () => withLog([
  row('2026-12-20T08:00:00Z', shafi, 'POST /products', hex('a')),
  row('2026-12-20T08:00:01Z', shafi, 'POST /media/products/:id/sign', hex('a')),
  row('2026-12-20T08:00:02Z', shafi, 'POST /media/products/:id/commit', hex('a')),
  row('2026-12-20T08:00:03Z', shafi, 'PUT /products/publish/:id', hex('a')),
  row('2026-12-20T08:10:00Z', shafi, 'POST /catalog-import/preview'),
  row('2026-12-20T08:20:00Z', shafi, 'DELETE /products/:id', hex('b')),
  row('2026-12-20T07:00:00Z', shafi, 'POST /auth/login'),
], async db => {
  await product(db, 'a', { created: '2026-12-20T08:00:00Z', by: shafi });
  const { totals } = await readActivitySummary(db, { from: '2026-12-20', to: '2026-12-20' });
  assert.deepEqual([totals.added, totals.edited, totals.photos, totals.visibility, totals.removed, totals.products, totals.productSaves, totals.changes, totals.signIns, totals.unlinkedAdds],
    [1, 0, 1, 1, 1, 2, 4, 4, 1, 0]);
  const { items } = await readActivityEntries(db, { from: '2026-12-20', to: '2026-12-20' });
  assert.equal(items.length, 5); // The four saves and the sign-in.
  assert.equal((await readActivityEntries(db, { from: '2026-12-20', to: '2026-12-20', kind: 'photos' })).items.length, 1);
}));

test('older records count only what they can prove', { skip: !uri }, () => withLog([
  row('2026-12-20T08:00:00Z', shafi, 'POST /products'),
  row('2026-12-20T08:01:00Z', shafi, 'POST /products/visibility'),
  row('2026-12-20T08:02:00Z', shafi, 'POST /catalog-import/commit'),
  row('2026-12-20T08:03:00Z', shafi, 'POST /catalog-import/commit', null, { items: 100 }),
  row('2026-12-20T08:04:00Z', shafi, 'POST /taxonomy/move'),
  row('2026-12-20T08:05:00Z', shafi, 'POST /taxonomy/move', null, { dryRun: true }),
  row('2026-12-20T08:06:00Z', shafi, 'POST /media/artwork/commit', null, { fields: ['kind', 'count', 'name', 'link'] }),
  row('2026-12-20T08:07:00Z', shafi, 'POST /media/artwork/commit', null, { fields: ['kind', 'categoryId'] }),
  row('2026-12-20T08:08:00Z', shafi, 'POST /media/artwork/commit', null, { fields: ['kind'] }),
  row('2026-12-20T08:09:00Z', shafi, 'POST /media/artwork/commit', null, { artwork: 'whatsapp', area: 'whatsapp' }),
], async db => {
  const range = { from: '2026-12-20', to: '2026-12-20' }, { totals } = await readActivitySummary(db, range);
  assert.deepEqual([totals.added, totals.unlinkedAdds, totals.imported, totals.uncountedBulk, totals.products], [0, 1, 100, 3, 0]);
  assert.deepEqual([totals.banners, totals.categories, totals.whatsapp, totals.other, totals.productSaves], [1, 1, 1, 1, 5]);
  // The area filter uses the corrected area on old records too.
  const inArea = async (area: string) => (await readActivityEntries(db, { ...range, area })).items.map(item => item.action);
  assert.deepEqual(await inArea('banners'), ['Published a banner']);
  assert.deepEqual(await inArea('categories'), ['Changed a category picture']);
  assert.equal((await inArea('products')).length, 5);
  assert.deepEqual(await inArea('other'), ['Uploaded artwork (type not recorded)']);
  assert.equal((await readActivitySummary(db, { ...range, area: 'banners' })).totals.changes, 1);
}));

test('person, area and kind filters agree with the totals; refused attempts are counted apart', { skip: !uri }, () => withLog([
  row('2026-12-20T08:00:00Z', shafi, 'PUT /products/:id', hex('a')),
  row('2026-12-20T08:01:00Z', omar, 'POST /orders/:id/confirm', hex('c')), row('2026-12-20T08:02:00Z', omar, 'POST /orders/:id/pack', hex('c')), row('2026-12-20T08:03:00Z', omar, 'POST /orders/:id/confirm', hex('d')),
  row('2026-12-20T08:04:00Z', omar, 'DELETE /products/:id', hex('a'), { outcome: 'refused', status: 403 }),
  row('2026-12-20T08:05:00Z', omar, 'POST /auth/login', null, { outcome: 'refused', status: 401, action: 'Signed in (refused)' }),
], async db => {
  const range = { from: '2026-12-20', to: '2026-12-20' };
  const mine = await readActivitySummary(db, { ...range, actor: String(omar) });
  assert.deepEqual(mine.people.map(person => person.name), ['Omar']);
  assert.deepEqual([mine.totals.orders, mine.totals.orderSteps, mine.totals.refused, mine.totals.removed, mine.totals.changes], [2, 3, 2, 0, 3]);
  assert.equal((await readActivitySummary(db, { ...range, area: 'products' })).totals.orders, 0);
  const refused = await readActivityEntries(db, { ...range, kind: 'refused' });
  assert.deepEqual(refused.items.map(item => [item.action, item.outcome]), [['Signed in', 'refused'], ['Stored text', 'refused']]);
  assert.equal((await readActivityEntries(db, { ...range, kind: 'orders', actor: String(omar) })).items.length, 3);
  const page = await readActivityEntries(db, { ...range, limit: '4' }); assert.ok(page.next);
  assert.equal((await readActivityEntries(db, { ...range, limit: '4', before: page.next! })).items.length, 2);
  for (const bad of [{ from: '2026-12-21', to: '2026-12-20' }, { from: '2026-02-30', to: '2026-03-01' }, { from: '2026-09-01', to: '2026-12-20' }, { ...range, actor: { $ne: '' } }, { ...range, extra: '1' }, {}]) {
    await assert.rejects(readActivitySummary(db, bad), { status: 400 }); await assert.rejects(readActivityEntries(db, bad), { status: 400 });
  }
  assert.equal((await readActivitySummary(db, { from: '2026-09-22', to: '2026-12-20' })).days.length, 90);
}));

test('entries name products, categories and orders, and never carry customer details', { skip: !uri }, () => withLog([
  row('2026-12-20T08:00:00Z', shafi, 'PUT /products/:id', hex('a'), { changes: [{ field: 'category', from: hex('e'), to: hex('f') }, { field: 'price', from: 5, to: 6 }], changed: ['category', 'price', 'description'] }),
  row('2026-12-20T08:01:00Z', shafi, 'DELETE /products/:id', hex('b')),
  row('2026-12-20T08:02:00Z', shafi, 'POST /orders/:id/confirm', hex('c')),
  row('2026-12-20T08:03:00Z', shafi, 'PUT /products/:id', hex('9')),
], async db => {
  await db.collection('products').insertMany([{ _id: new ObjectId(hex('a')), name: 'Sun cream' }, { _id: new ObjectId(hex('b')), name: 'Old soap', archivedAt: new Date() }]);
  await db.collection('categories').insertMany([{ _id: new ObjectId(hex('e')), name: 'Skin' }, { _id: new ObjectId(hex('f')), name: 'Sun' }]);
  await db.collection('orders').insertOne({ _id: new ObjectId(hex('c')), orderId: 1042, customer: { name: 'Private Person', mobile: '0501234567' } });
  const answer = await readActivityEntries(db, { from: '2026-12-20', to: '2026-12-20' }), [gone, order, removed, edited] = answer.items;
  assert.deepEqual(edited!.targets, [{ type: 'product', id: hex('a'), label: 'Sun cream', open: true }]);
  assert.deepEqual(edited!.changes[0], { field: 'category', from: 'Skin', to: 'Sun' }); assert.deepEqual(edited!.changedFields, ['description']);
  assert.deepEqual([removed!.targets[0]!.label, removed!.targets[0]!.open, removed!.changedFields], ['Old soap', false, null]);
  assert.deepEqual([order!.targets[0]!.type, order!.targets[0]!.label], ['order', '1042']);
  assert.deepEqual([gone!.targets[0]!.label, gone!.targets[0]!.open], [null, false]);
  assert.doesNotMatch(JSON.stringify(answer), /Private Person|0501234567/);
}));

test('the period reads use the existing indexes', { skip: !uri }, () => withLog(
  Array.from({ length: 2000 }, (_, index) => row(new Date(Date.UTC(2026, 9, 1) + index * 3600000).toISOString(), index % 2 ? shafi : omar, 'PUT /products/:id', hex('a'))), async db => {
    const at = { $gte: new Date('2026-12-01T00:00:00Z'), $lt: new Date('2026-12-02T00:00:00Z') };
    for (const [match, index] of [[{ at }, 'staff_activity_recent'], [{ at, actorId: shafi }, 'staff_activity_person']] as const) {
      const plan = JSON.stringify((await db.collection('staff_activity').find(match).explain('queryPlanner')).queryPlanner.winningPlan);
      assert.ok(plan.includes(index), plan);
    }
    const ids = { $in: [hex('a'), hex('b')].map(id => new ObjectId(id)) };
    for (const [collection, match, index] of [['catalog_audit', { entityId: ids, collection: 'products' }, 'catalog_audit_history'], ['catalog_import_changes', { productId: ids }, 'catalog_import_change_product'], ['inventory_adjustments', { productId: ids, reason: 'x' }, 'inventory_product_history'], ['catalog_audit', { _id: { $gte: new ObjectId(hex('a')) }, collection: 'products', 'after.published': true }, '_id_']] as const) {
      const plan = JSON.stringify((await db.collection(collection).find(match).explain('queryPlanner')).queryPlanner.winningPlan);
      assert.ok(plan.includes(index), plan);
    }
  }));
test('records written now can still be read by the earlier page, and by the new one', { skip: !uri }, () => withLog([row('2026-12-12T08:00:00Z', omar, 'GET /x')], async db => {
  const id = new ObjectId(hex('d')), token = 'a'.repeat(43), created = new ObjectId(hex('9'));
  await db.collection('products').insertOne({ _id: id, name: 'Old name', price: 10, brand: 'A', description: 'old' });
  const app = express(); app.use(express.json());
  app.use(staffActivity({ auth: { authenticate: async () => ({ id: String(shafi), username: 'shafi', name: 'Shafi', role: 'admin', cities: [] }) }, getDb: async () => db, logger: { log: () => assert.fail('The record was not written') } }));
  app.put('/api/products/:id', async (req, res) => { await db.collection('products').updateOne({ _id: id }, { $set: req.body as Record<string, unknown> }); res.json({ ok: true }); });
  app.post('/api/products', (_req, res) => { res.status(201).json({ product: { _id: created } }); });
  app.post('/api/products/visibility', (_req, res) => { res.json({ results: [{ id: String(id), ok: true, changed: true }] }); });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const send = (method: string, path: string, body: unknown) => fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api${path}`, { method, headers: { 'content-type': 'application/json', cookie: '__Host-almina_session=' + token }, body: JSON.stringify(body) });
  try {
    await send('PUT', '/products/' + String(id), { name: 'New name', price: 12.5, brand: 'B', featured: true, description: 'new' });
    await send('POST', '/products', { name: 'Another' }); await send('POST', '/products/visibility', { live: true });
    for (let tries = 0; tries < 100 && await db.collection('staff_activity').countDocuments({ actorId: shafi }) < 3; tries++) await new Promise(resolve => setTimeout(resolve, 20));
    const page = staffActivityPageSchema.parse(JSON.parse(JSON.stringify(await readStaffActivity(db, { days: '7', limit: '50', actor: String(shafi) }))));
    assert.equal(page.items.length, 3);
    assert.deepEqual(page.items.find(item => item.changes.length)?.changes.map(change => change.field).sort(), ['brand', 'featured', 'name', 'price']);
    const today = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10), before = new Date(Date.now() + 4 * 3600000 - 86400000).toISOString().slice(0, 10);
    const { totals } = await readActivitySummary(db, { from: before, to: today, actor: String(shafi) });
    assert.deepEqual([totals.edited, totals.visibility, totals.unlinkedAdds, totals.uncountedBulk], [1, 1, 0, 0]);
  } finally { server.close(); }
}));

test('a product is made live once, on its UAE day, for the person who first put it on sale', { skip: !uri }, () => withLog([row('2026-12-20T08:00:00Z', omar, 'GET /x')], async db => {
  await db.collection<{ _id: ObjectId; name: string; role: string }>('users').insertMany([{ _id: shafi, name: 'Shafi', role: 'admin' }, { _id: omar, name: 'Omar', role: 'admin' }]);
  // Saved and published in one go, one second before and one second after midnight in the UAE.
  await product(db, 'a', { created: '2026-12-19T19:59:59Z', by: shafi });
  await product(db, 'b', { created: '2026-12-19T20:00:01Z', by: shafi });
  // Saved as a draft (hidden once its photos were up), published by someone else a day later, then hidden and shown again.
  const drafted = await product(db, 'c', { created: '2026-12-19T08:00:00Z', by: shafi, steps: [['2026-12-19T08:01:30Z', shafi, false], ['2026-12-20T09:00:00Z', omar, true], ['2026-12-20T10:00:00Z', omar, false], ['2026-12-20T11:00:00Z', shafi, true], ['2026-12-20T12:00:00Z', shafi, false], ['2026-12-20T13:00:00Z', shafi, true]] });
  // Still a draft; on sale long before anyone was recorded; and made live, then removed.
  await product(db, 'd', { created: '2026-12-20T08:00:00Z', by: shafi, steps: [['2026-12-20T08:00:20Z', shafi, false]] });
  await product(db, 'e', { created: '2026-01-05T08:00:00Z', steps: [['2026-12-20T08:00:00Z', omar, false], ['2026-12-20T08:30:00Z', omar, true]] });
  await product(db, 'f', { created: '2026-12-20T08:10:00Z', by: shafi, fields: { archivedAt: new Date('2026-12-20T09:00:00Z'), disabled: true, published: false } });
  const range = { from: '2026-12-19', to: '2026-12-20' }, summary = await readActivitySummary(db, range);
  const pick = (counts: typeof summary.totals) => [counts.live, counts.liveNow, counts.liveAgain, counts.added, counts.waiting];
  assert.deepEqual(pick(summary.totals), [4, 3, 2, 5, 1]);
  assert.deepEqual(summary.days.map(day => pick(day.counts)), [[1, 1, 0, 2, 0], [3, 2, 2, 3, 1]]);
  const of = (name: string) => pick(summary.people.find(person => person.name === name)!.counts);
  assert.deepEqual(of('Shafi'), [3, 2, 1, 5, 1]); assert.deepEqual(of('Omar'), [1, 1, 1, 0, 0]);
  // The parts always add up to the total: by day and by person.
  assert.equal(summary.days.flatMap(day => day.people).reduce((sum, person) => sum + (person.counts.live ?? 0), 0), summary.totals.live);
  assert.deepEqual(pick((await readActivitySummary(db, { ...range, actor: String(omar) })).totals), [1, 1, 1, 0, 0]);
  assert.equal((await readActivitySummary(db, { ...range, area: 'orders' })).totals.live, undefined);
  const list = await readActivityProducts(db, range);
  assert.deepEqual([list.total, list.live, list.waiting], [4, 4, 1]); assert.deepEqual(list.items.map(item => item.code), ['PD-c', 'PD-f', 'PD-b', 'PD-a']);
  assert.deepEqual(list.items[0], { id: drafted, code: 'PD-c', name: 'Product c', imported: false, state: 'live', added: { at: '2026-12-19T08:00:00.000Z', by: 'Shafi' }, live: { at: '2026-12-20T09:00:00.000Z', by: 'Omar' } });
  assert.equal(list.items[1]!.state, 'removed');
  assert.deepEqual((await readActivityProducts(db, { ...range, show: 'waiting' })).items.map(item => item.code), ['PD-d']);
  assert.deepEqual((await readActivityProducts(db, { ...range, actor: String(omar) })).items.map(item => item.code), ['PD-c']);
  assert.equal((await readActivityProducts(db, { ...range, limit: '1' })).items.length, 1);
  for (const bad of [{}, { ...range, show: 'all' }, { ...range, limit: '0' }, { ...range, limit: '5001' }, { ...range, actor: { $ne: '' } }]) await assert.rejects(readActivityProducts(db, bad), { status: 400 });
}));

test('imported products count when they are published, and an import never earns a second first time', { skip: !uri }, () => withLog([row('2026-12-20T08:00:00Z', omar, 'GET /x')], async db => {
  const fresh = await product(db, 'a', { created: '2026-12-19T08:00:00Z', by: omar, steps: [['2026-12-20T08:00:00Z', shafi, true, false]], fields: { catalogManaged: true } });
  const waiting = await product(db, 'b', { created: '2026-12-20T08:00:00Z', by: omar, fields: { catalogManaged: true, disabled: true, published: false } });
  // Added and live in the morning, hidden by an import that updated it, then published again.
  const updated = await product(db, 'c', { created: '2026-12-20T05:00:00Z', by: shafi, steps: [['2026-12-20T09:00:00Z', omar, true, false]], fields: { catalogManaged: true } });
  await db.collection('catalog_import_changes').insertMany([{ productId: new ObjectId(fresh), actor: String(omar), previous: null, createdAt: new Date('2026-12-19T08:00:00Z') }, { productId: new ObjectId(waiting), actor: String(omar), previous: null, createdAt: new Date('2026-12-20T08:00:00Z') },
    { productId: new ObjectId(updated), actor: String(omar), previous: { _id: new ObjectId(updated), disabled: false }, createdAt: new Date('2026-12-20T08:00:00Z') }]);
  const { totals, people } = await readActivitySummary(db, { from: '2026-12-19', to: '2026-12-20' });
  assert.deepEqual([totals.live, totals.liveImported, totals.liveAgain, totals.added, totals.waiting], [2, 1, 1, 1, 0]);
  assert.equal(people.find(person => person.id === String(shafi))!.counts.live, 2);
  assert.equal((await readActivityProducts(db, { from: '2026-12-19', to: '2026-12-20' })).items.find(item => item.id === fresh)!.imported, true);
}));

test('the shop\'s own create, publish, hide and remove leave the records these counts read', { skip: !uri }, () => withLog([row('2026-12-20T08:00:00Z', omar, 'GET /x')], async db => {
  const category = new ObjectId(); await db.collection('categories').insertOne({ _id: category, name: 'Care' }); await db.collection('stores').insertOne({ name: 'Shop' });
  const create = async (name: string) => String((await createCatalogProduct(db, { name, category: String(category), barcode: '', price: '10', stock: '1', productType: 'general', brand: 'Brand' }, String(shafi)))._id);
  const published = await create('Published hand cream'), draft = await create('Draft hand cream'), removed = await create('Removed hand cream');
  await toggleCatalogVisibility(db, 'products', draft, String(shafi));
  await archiveEntity(db, 'products', removed, String(shafi));
  await toggleCatalogVisibility(db, 'products', published, String(shafi)); await setProductsVisibility(db, { ids: [published], live: true }, String(omar));
  const today = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10), yesterday = new Date(Date.now() + 4 * 3600000 - 86400000).toISOString().slice(0, 10), range = { from: yesterday, to: today };
  // Hidden seconds after it was added, `published` reads as a draft that Omar then put on sale: still one product, once.
  let { totals } = await readActivitySummary(db, range); assert.deepEqual([totals.added, totals.live, totals.liveNow, totals.liveAgain, totals.waiting], [3, 2, 1, 0, 1]);
  const results = await setProductsVisibility(db, { ids: [draft], live: true }, String(omar)); assert.equal(results.results[0]!.changed, true);
  ({ totals } = await readActivitySummary(db, range)); assert.deepEqual([totals.added, totals.live, totals.liveNow, totals.waiting], [3, 3, 2, 0]);
  // A prescription item is never on sale, and a batch file is not work entered by hand.
  await createCatalogProduct(db, { name: 'Prescription tablets', category: String(category), barcode: '', price: '10', stock: '1', productType: 'prescription' }, String(shafi));
  await createLegacyCatalogBatch(db, [{ name: 'Batch soap', category: 'Care', price: '5', stock: '1', barcode: '' }, { name: 'Batch shampoo', category: 'Care', price: '5', stock: '1', barcode: '' }], String(shafi));
  ({ totals } = await readActivitySummary(db, range)); assert.deepEqual([totals.added, totals.live, totals.liveImported, totals.waiting], [4, 5, 2, 1]);
}));

test('entries say which way a product was switched', { skip: !uri }, () => withLog([
  row('2026-12-20T08:00:00Z', shafi, 'PUT /products/publish/:id', hex('a'), { changes: [{ field: 'disabled', from: true, to: false }, { field: 'published', from: false, to: true }], changed: ['disabled', 'published'] }),
  row('2026-12-20T08:01:00Z', shafi, 'PUT /products/publish/:id', hex('a'), { changes: [{ field: 'disabled', from: false, to: true }, { field: 'published', from: null, to: false }] }),
  row('2026-12-20T08:02:00Z', shafi, 'POST /products/visibility', null, { targetIds: [hex('a')], live: true }), row('2026-12-20T08:03:00Z', shafi, 'POST /products/visibility', null, { targetIds: [hex('a')] }),
], async db => {
  const { items } = await readActivityEntries(db, { from: '2026-12-20', to: '2026-12-20' });
  assert.deepEqual(items.map(item => item.action), ['Showed or hid several products', 'Made products live', 'Hid a product', 'Made a product live']);
  assert.deepEqual(items.map(item => item.changes.length + (item.changedFields?.length ?? 0)), [0, 0, 0, 0]);
}));

test('an old product published today counts today; the draft rule cannot take credit from a colleague; missing names are said, not counted', { skip: !uri }, () => withLog([row('2026-12-20T08:00:00Z', omar, 'GET /x')], async db => {
  // Created long before the period and still hidden, then published by the shop's own switch.
  const old = await product(db, 'a', { created: '2026-10-20T08:00:00Z', by: shafi, steps: [['2026-10-20T08:01:00Z', shafi, false]], fields: { price: 10 } });
  await toggleCatalogVisibility(db, 'products', old, String(omar));
  const now = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10), today = { from: now, to: now };
  const summary = await readActivitySummary(db, today); assert.deepEqual([summary.totals.live, summary.totals.added], [1, 0]);
  assert.deepEqual((await readActivityProducts(db, today)).items.map(item => item.id), [old]);
  // Omar hides Shafi's new product after five minutes and shows it again: it stays Shafi's.
  await product(db, 'b', { created: '2026-12-20T08:00:00Z', by: shafi, steps: [['2026-12-20T08:05:00Z', omar, false], ['2026-12-20T08:06:00Z', omar, true]] });
  // An import hides a product five minutes after it was added: it had been made live.
  const updated = await product(db, 'c', { created: '2026-12-20T09:00:00Z', by: shafi, fields: { catalogManaged: true, disabled: true, published: false } });
  await db.collection('catalog_import_changes').insertOne({ productId: new ObjectId(updated), actor: String(shafi), previous: { _id: new ObjectId(updated), disabled: false }, createdAt: new Date('2026-12-20T09:05:00Z') });
  // No record of who added it.
  await product(db, 'd', { created: '2026-12-20T10:00:00Z' });
  const day = { from: '2026-12-20', to: '2026-12-20' }, { totals, people } = await readActivitySummary(db, day);
  assert.deepEqual([totals.live, totals.added, totals.liveAgain, totals.liveUnknown, totals.addedUnknown], [2, 2, 1, 1, 1]);
  assert.deepEqual(people.map(person => [person.id, person.counts.live]), [[String(shafi), 2], [String(omar), 0]]);
  // Every count opens a list of exactly that many products.
  for (const [show, count] of [['live', totals.live], ['added', totals.added], ['waiting', totals.waiting]] as const) assert.equal((await readActivityProducts(db, { ...day, show })).total, count);
}));

test('when the product records cannot be read, made live is unknown and never zero', { skip: !uri }, () => withLog([row('2026-12-20T08:00:00Z', shafi, 'POST /products', hex('a'))], async db => {
  const broken = new Proxy(db, { get: (target, key) => key === 'collection' ? (name: string) => name === 'catalog_audit' ? { find: () => { throw new Error('unavailable'); } } : target.collection(name) : Reflect.get(target, key) as unknown });
  const { totals } = await readActivitySummary(broken, { from: '2026-12-20', to: '2026-12-20' });
  assert.deepEqual([totals.live, totals.added], [undefined, 1]);
}));
