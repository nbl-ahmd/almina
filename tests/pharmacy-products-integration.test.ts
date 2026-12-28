import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { hash } from 'bcryptjs';
import { MongoClient, ObjectId, type Db } from 'mongodb';
import { pharmacyProductListSchema, type Staff } from '@almina/contracts';
import { pharmacyProducts, setPharmacyAvailability } from '../apps/api/src/modules/catalog/pharmacy';
import { adminCatalogue } from '../apps/api/src/modules/catalog/admin-catalogue';
import { setProductLive, setProductsVisibility, toggleCatalogVisibility } from '../apps/api/src/modules/media/metadata';
import { archiveEntity } from '../apps/api/src/modules/media/retention';
import { createCatalogProduct } from '../apps/api/src/modules/catalog/creation';
import { readActivitySummary, readActivityEntries } from '../apps/api/src/modules/audit/summary';
import { createBranch } from '../apps/api/src/modules/delivery/branches';
import { liveSwitchFallback } from '../apps/web/src/lib/admin/gateway-policy';
import { createCommerceService } from '../apps/api/src/modules/orders/commerce';
import { applyIndexes } from '../apps/api/src/database/indexes';
import { migrateCommerce } from '../scripts/migrations/commerce';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');
const photo = 'https://res.cloudinary.com/synthetic/image/upload/v1/item.webp', password = 'synthetic-test-password';

type Shop = { db: Db; admin: string; legacyStaff: string; pharmacy: string; other: string; category: ObjectId; id: Record<string, string> };
async function withShop(run: (shop: Shop) => Promise<void>) {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_pharmacy_' + randomUUID().replaceAll('-', ''));
  try {
    await applyIndexes(db);
    const admin = new ObjectId(), legacyStaff = new ObjectId(), category = new ObjectId();
    await db.collection('users').insertMany([
      { _id: admin, username: 'synthetic-admin', name: 'Synthetic Admin', role: 'admin', cities: [], password: await hash(password, 4) },
      { _id: legacyStaff, username: 'synthetic-staff', name: 'Synthetic Staff', role: 'user', cities: ['City A'], password: await hash(password, 4) },
    ]);
    const branch = (name: string, username: string, revision: number) => createBranch(db, { revision, branch: { id: randomUUID(), name, enabled: false, areaIds: [] }, login: { username, password } }, String(admin));
    const first = await branch('North pharmacy', 'synthetic-north', 0), second = await branch('South pharmacy', 'synthetic-south', first.routing.revision);
    const login = (username: string) => second.logins.find(item => item.username === username)!.id;
    await db.collection('categories').insertOne({ _id: category, name: 'Care', disabled: false });
    const base = { category, price: 20, stock: 5, brand: 'Acme', description: 'Synthetic', vat: false, cloudinaryImages: [photo] };
    const products = {
      sold: { ...base, product_id: 'PD1', name: 'Sunscreen lotion', barcode: '6291000000011', productType: 'general', disabled: false, published: true },
      // An old document: no published flag, no type, a short name. On sale today, and it must be possible to put back.
      old: { category, product_id: 'PD2', name: 'Balm', price: 5, stock: 0 },
      draft: { ...base, product_id: 'PD3', name: 'Draft cream', productType: 'general', disabled: true, published: false },
      hidden: { ...base, product_id: 'PD4', name: 'Hidden cream', productType: 'general', disabled: false, published: true },
      archived: { ...base, product_id: 'PD5', name: 'Archived cream', disabled: true, published: false, archivedAt: new Date() },
    };
    const id = Object.fromEntries(await Promise.all(Object.entries(products).map(async ([key, value]) => [key, String((await db.collection('products').insertOne(value)).insertedId)])));
    await setProductsVisibility(db, { ids: [id.hidden!], live: false }, String(admin));
    await run({ db, admin: String(admin), legacyStaff: String(legacyStaff), pharmacy: login('synthetic-north'), other: login('synthetic-south'), category, id });
  } finally { await db.dropDatabase(); await client.close(); }
}
const product = (shop: Shop, key: string) => shop.db.collection('products').findOne({ _id: new ObjectId(shop.id[key]) });
const audits = (shop: Shop, key: string) => shop.db.collection('catalog_audit').find({ entityId: new ObjectId(shop.id[key]) }).sort({ _id: 1 }).toArray();

test('a pharmacy sees stock for what is on sale or turned off by a pharmacy, without prices, drafts or hidden products', { skip: !uri }, () => withShop(async shop => {
  const { db, pharmacy, id } = shop;
  const all = pharmacyProductListSchema.parse(await pharmacyProducts(db, {}, pharmacy));
  assert.deepEqual(all.items.map(item => [item.productId, item.stock, item.available, item.turnedOff]), [['PD1', 5, true, null], ['PD2', 0, true, null]]);
  assert.deepEqual(all.counts, { all: 2, on: 2, off: 0, outofstock: 1 });
  assert.deepEqual(all.categories, [{ id: String(shop.category), name: 'Care' }]);
  assert.doesNotMatch(JSON.stringify(all), /price|vat|description/i);
  await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
  const off = await pharmacyProducts(db, { view: 'off' }, shop.other);
  assert.deepEqual(off.items.map(item => [item.productId, item.available, item.turnedOff?.by]), [['PD1', false, 'North pharmacy']]);
  assert.deepEqual(off.counts, { all: 2, on: 1, off: 1, outofstock: 1 });
  assert.deepEqual((await pharmacyProducts(db, { q: '6291000000011' }, pharmacy)).items.map(item => item.productId), ['PD1']);
  assert.deepEqual((await pharmacyProducts(db, { view: 'outofstock', category: String(shop.category) }, pharmacy)).items.map(item => item.productId), ['PD2']);
  assert.deepEqual((await pharmacyProducts(db, { limit: '1', offset: '1' }, pharmacy)).items.map(item => item.productId), ['PD2']);
  assert.equal((await pharmacyProducts(db, { q: '.*' }, pharmacy)).total, 0, 'search text is never a pattern');
  for (const bad of [{ view: 'hidden' }, { filter: '{}' }, { q: { $ne: '' } }, { limit: '5000' }]) await assert.rejects(pharmacyProducts(db, bad, pharmacy), { code: 'INVALID_REQUEST' });
}));

test('off and on change only what customers can buy, and every change is recorded once', { skip: !uri }, () => withShop(async shop => {
  const { db, pharmacy, other, id } = shop;
  for (const key of ['sold', 'old']) {
    const before = (await product(shop, key))!;
    assert.deepEqual(await setPharmacyAvailability(db, { id: id[key], available: false }, pharmacy), { id: id[key], available: false, changed: true });
    assert.equal((await setPharmacyAvailability(db, { id: id[key], available: false }, other)).changed, false, 'a repeat changes nothing');
    const off = (await product(shop, key))!;
    assert.deepEqual([off.disabled, off.published, off.pharmacyOff.actor], [true, false, pharmacy]);
    // Another pharmacy may put it back: the stock is shared.
    assert.equal((await setPharmacyAvailability(db, { id: id[key], available: true }, other)).changed, true);
    assert.equal((await setPharmacyAvailability(db, { id: id[key], available: true }, pharmacy)).changed, false);
    assert.deepEqual(await product(shop, key), { ...before, disabled: false, published: true }, 'stock, price and review stamps are untouched');
    const rows = await audits(shop, key);
    assert.deepEqual(rows.map(row => [row.actor, row.collection, row.after]), [[pharmacy, 'products', { disabled: true, published: false }], [other, 'products', { disabled: false, published: true }]]);
    assert.ok(rows.every(row => typeof row.branchId === 'string' && row.createdAt instanceof Date));
  }
  assert.equal(await db.collection('inventory_adjustments').countDocuments({}), 0);
}));

test('a pharmacy cannot publish a draft, undo an administrator, or restore something no longer sellable', { skip: !uri }, () => withShop(async shop => {
  const { db, admin, pharmacy, id } = shop;
  for (const key of ['draft', 'hidden', 'archived']) for (const available of [true, false])
    await assert.rejects(setPharmacyAvailability(db, { id: id[key], available }, pharmacy), { code: 'PRODUCT_UNAVAILABLE' }, `${key} ${available}`);
  await assert.rejects(setPharmacyAvailability(db, { id: String(new ObjectId()), available: true }, pharmacy), { code: 'NOT_FOUND' });
  for (const bad of [{ id: id.sold }, { id: id.sold, available: 'false' }, { id: id.sold, available: false, price: 1 }, { id: { $ne: null }, available: false }])
    await assert.rejects(setPharmacyAvailability(db, bad, pharmacy), { code: 'INVALID_REQUEST' });

  // An administrator hides a product the pharmacy had turned off: it is the administrator's from then on.
  await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
  assert.equal((await setProductsVisibility(db, { ids: [id.sold!], live: false }, admin)).results[0]!.changed, true);
  assert.equal((await product(shop, 'sold'))!.pharmacyOff, undefined);
  assert.equal((await audits(shop, 'sold')).at(-1)!.reason, 'Kept hidden by administrator');
  await assert.rejects(setPharmacyAvailability(db, { id: id.sold, available: true }, pharmacy), { code: 'PRODUCT_UNAVAILABLE' });
  // An administrator puts it on sale, then hides it: an earlier pharmacy mark must not come back.
  await toggleCatalogVisibility(db, 'products', id.sold!, admin);
  await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
  await toggleCatalogVisibility(db, 'products', id.sold!, admin);
  assert.equal((await product(shop, 'sold'))!.pharmacyOff, undefined);
  await toggleCatalogVisibility(db, 'products', id.sold!, admin);
  await assert.rejects(setPharmacyAvailability(db, { id: id.sold, available: true }, pharmacy), { code: 'PRODUCT_UNAVAILABLE' });

  // Changed while it was off: prescription, switched off elsewhere, or archived.
  await setPharmacyAvailability(db, { id: id.old, available: false }, pharmacy);
  const set = (fields: object) => db.collection('products').updateOne({ _id: new ObjectId(id.old) }, { $set: fields });
  await set({ sale: true }); await assert.rejects(setPharmacyAvailability(db, { id: id.old, available: true }, pharmacy), { code: 'CATALOG_REVIEW_REQUIRED' }, 'an offer without an offer price');
  await set({ sale: false, productType: 'prescription' }); await assert.rejects(setPharmacyAvailability(db, { id: id.old, available: true }, pharmacy), { code: 'CATALOG_REVIEW_REQUIRED' });
  await set({ productType: 'general', active: false }); await assert.rejects(setPharmacyAvailability(db, { id: id.old, available: true }, pharmacy), { code: 'PRODUCT_UNAVAILABLE' });
  await archiveEntity(db, 'products', id.old!, admin);
  assert.equal((await product(shop, 'old'))!.pharmacyOff, undefined);
  await assert.rejects(setPharmacyAvailability(db, { id: id.old, available: true }, pharmacy), { code: 'PRODUCT_UNAVAILABLE' });
}));

test('administrators see who turned a product off, and "Make all ready live" leaves it alone', { skip: !uri }, () => withShop(async ({ db, pharmacy, id }) => {
  const ready = async () => (await adminCatalogue(db, { view: 'hidden', filter: 'ready' })).items.map(item => item.productId).sort();
  assert.deepEqual(await ready(), ['PD3', 'PD4']);
  await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
  assert.deepEqual(await ready(), ['PD3', 'PD4']);
  assert.equal((await adminCatalogue(db, {})).counts.filters.ready, 2);
  const row = async (asked: boolean) => (await adminCatalogue(db, {}, asked ? { pharmacy: true } : {})).items.find(item => item.productId === 'PD1')!;
  assert.equal((await row(true)).pharmacyOff?.by, 'North pharmacy'); assert.equal((await row(true)).ready, false);
  assert.equal('pharmacyOff' in await row(false), false, 'a website that does not ask gets the shape it knows');
}));

test('only an enabled pharmacy login may use it, whoever asks', { skip: !uri }, () => withShop(async ({ db, admin, legacyStaff, pharmacy, id }) => {
  const refused = async (actor: string) => {
    await assert.rejects(pharmacyProducts(db, {}, actor), { code: 'FORBIDDEN' });
    await assert.rejects(setPharmacyAvailability(db, { id: id.sold, available: false }, actor), { code: 'FORBIDDEN' });
  };
  for (const actor of [admin, legacyStaff, String(new ObjectId()), 'nobody']) await refused(actor);
  await db.collection('users').updateOne({ _id: new ObjectId(pharmacy) }, { $set: { disabled: true } });
  await refused(pharmacy);
}));

test('an administrator\'s switch sets the state that was chosen, whatever changed meanwhile and however often it is sent', { skip: !uri }, () => withShop(async shop => {
  const { db, admin, pharmacy, id } = shop, state = async (key: string) => { const found = (await product(shop, key))!; return [found.disabled, found.published, found.pharmacyOff !== undefined]; };
  const set = (key: string, live: boolean) => setProductLive(db, id[key]!, { live }, admin);
  // The list still says "on sale", but a pharmacy has turned it off. Hiding keeps it off, and takes it over from the pharmacy.
  await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
  assert.deepEqual(await set('sold', false), { id: id.sold, live: false, changed: true });
  assert.deepEqual(await state('sold'), [true, false, false]);
  const kept = (await audits(shop, 'sold')).at(-1)!;
  assert.equal(kept.reason, 'Kept hidden by administrator'); assert.equal('disabled' in kept.after || 'published' in kept.after, false);
  await assert.rejects(setPharmacyAvailability(db, { id: id.sold, available: true }, pharmacy));
  // Sent again, nothing moves and nothing is written.
  let written = (await audits(shop, 'sold')).length;
  assert.equal((await set('sold', false)).changed, false); assert.equal((await audits(shop, 'sold')).length, written);
  // The list still says "hidden", but someone has published it. Publishing keeps it on sale.
  assert.equal((await set('sold', true)).changed, true); written = (await audits(shop, 'sold')).length;
  assert.equal((await set('sold', true)).changed, false);
  assert.deepEqual(await state('sold'), [false, true, false]); assert.equal((await audits(shop, 'sold')).length, written);
  // An explicit "publish" still replaces a pharmacy's off.
  await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
  assert.equal((await set('sold', true)).changed, true); assert.deepEqual(await state('sold'), [false, true, false]);
  // Two people hiding at once: one change, one record.
  written = (await audits(shop, 'sold')).length;
  const both = await Promise.all([set('sold', false), set('sold', false)]);
  assert.deepEqual(both.map(item => item.changed).sort(), [false, true]); assert.deepEqual(await state('sold'), [true, false, false]);
  const added = (await audits(shop, 'sold')).slice(written); assert.equal(added.length, 1);
  assert.deepEqual([added[0]!.before, added[0]!.after], [{ disabled: false, published: true }, { disabled: true, published: false }]);
  // An old document without a type can be hidden and shown again, as with the earlier switch. A wrong price never prevents hiding.
  await set('old', false); await set('old', true); assert.deepEqual(await state('old'), [false, true, false]);
  await db.collection('products').updateOne({ _id: new ObjectId(id.old) }, { $set: { price: 'free' } });
  await assert.rejects(toggleCatalogVisibility(db, 'categories', id.old!, admin), { code: 'NOT_FOUND' });
  assert.equal((await set('old', false)).changed, true); await assert.rejects(set('old', true)); assert.equal((await state('old'))[0], true);
  await assert.rejects(set('archived', true), { code: 'PRODUCT_UNAVAILABLE' });
  for (const body of [{}, { live: 'false' }, { live: false, price: 1 }, null]) await assert.rejects(setProductLive(db, id.sold!, body, admin), { code: 'INVALID_REQUEST' });
  assert.deepEqual([(await product(shop, 'sold'))!.price, (await product(shop, 'sold'))!.stock], [20, 5]);
}));

test('the staff counts and entries read the administrator\'s switch, and leave out a request that changed nothing', { skip: !uri }, () => withShop(async shop => {
  const { db, admin, pharmacy, id } = shop, require = createRequire(new URL('../backend/package.json', import.meta.url));
  const server = createServer(require('./app.js').createLegacyApp({ getCommerceDb: () => db, origins: ['http://localhost:3000'], development: true }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}/api/`, browser = { Origin: 'http://localhost:3000', 'X-CSRF-Protection': '1', 'Content-Type': 'application/json' };
  try {
    const signIn = await fetch(origin + 'auth/login', { method: 'POST', headers: browser, body: JSON.stringify({ username: 'synthetic-admin', password }) });
    const headers = { ...browser, Cookie: signIn.headers.getSetCookie()[0]!.split(';')[0]! };
    const put = (key: string, live: boolean, query = '') => fetch(`${origin}products/live/${id[key]}${query}`, { method: 'PUT', headers, body: JSON.stringify({ live }) });
    assert.equal((await fetch(`${origin}products/live/${id.sold}`, { method: 'PUT', headers: browser, body: '{"live":false}' })).status, 401);
    assert.equal((await put('sold', false, '?x=1')).status, 400);
    const day = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10), range = { from: day, to: day };
    const before = (await readActivitySummary(db, range)).totals;
    await setPharmacyAvailability(db, { id: id.sold, available: false }, pharmacy);
    // Kept hidden, repeated, published, repeated, hidden, repeated.
    for (const [live, changed] of [[false, true], [false, false], [true, true], [true, false], [false, true], [false, false]] as const) {
      const response = await put('sold', live); assert.equal(response.status, 200); assert.deepEqual(await response.json(), { id: id.sold, live, changed });
    }
    const log = async () => (await readActivityEntries(db, { ...range, limit: '50' })).items.filter(item => item.actorId === admin && item.area === 'products' && item.outcome === 'done');
    for (let tries = 0; tries < 50 && (await log()).length < 3; tries++) await new Promise(resolve => setTimeout(resolve, 20));
    await new Promise(resolve => setTimeout(resolve, 200));
    // Each record is written after its answer, so two close together may be stored in either order.
    assert.deepEqual((await log()).map(item => item.action).sort(), ['Hid a product', 'Kept a product hidden', 'Made a product live']);
    const { totals } = await readActivitySummary(db, range);
    assert.deepEqual([totals.live, (totals.liveAgain ?? 0) - (before.liveAgain ?? 0), totals.productSaves - before.productSaves], [before.live, 1, 3]);
    // A draft published with this switch counts once as made live, however often it is sent.
    for (const changed of [true, false]) assert.equal((await (await put('draft', true)).json()).changed, changed);
    assert.equal((await readActivitySummary(db, range)).totals.live, (before.live ?? 0) + 1);
    // The editor is told that a pharmacy keeps a product off, and nothing about who.
    const detail = async (key: string) => (await (await fetch(`${origin}products/${id[key]}`, { headers })).json()) as Record<string, unknown>;
    assert.equal((await detail('old')).turnedOffByPharmacy, false); await setPharmacyAvailability(db, { id: id.old, available: false }, pharmacy);
    assert.deepEqual([(await detail('old')).turnedOffByPharmacy, 'pharmacyOff' in await detail('old')], [true, false]);
    // A website that is newer than the API reaches the same result through the request the older API already has.
    const older = (path: string, init: RequestInit) => fetch(origin + path, { ...init, headers });
    for (const [live, changed] of [[false, false], [true, true], [true, false]] as const) {
      const response = await liveSwitchFallback(older, 'PUT', `products/live/${id.sold}`, Buffer.from(JSON.stringify({ live })));
      assert.deepEqual([response?.status, await response?.json()], [200, { id: id.sold, live, changed }]);
    }
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}));

test('over HTTP a pharmacy login gets this list and switch and nothing else about products', { skip: !uri }, () => withShop(async shop => {
  const { db, id } = shop, require = createRequire(new URL('../backend/package.json', import.meta.url));
  const server = createServer(require('./app.js').createLegacyApp({ getCommerceDb: () => db, origins: ['http://localhost:3000'], development: true }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`, browser = { Origin: 'http://localhost:3000', 'X-CSRF-Protection': '1', 'Content-Type': 'application/json' };
  const signIn = async (username: string) => {
    const response = await fetch(origin + '/api/auth/login', { method: 'POST', headers: browser, body: JSON.stringify({ username, password }) });
    assert.equal(response.status, 200); return { ...browser, Cookie: response.headers.getSetCookie()[0]!.split(';')[0]! };
  };
  try {
    const store = await signIn('synthetic-north'), staff = await signIn('synthetic-staff'), admin = await signIn('synthetic-admin');
    const call = (headers: Record<string, string>, method: string, path: string, body?: object) => fetch(origin + '/api/' + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    const list = await call(store, 'GET', 'products/pharmacy/list?view=on');
    assert.equal(list.status, 200); assert.equal(pharmacyProductListSchema.parse(await list.json()).total, 2);
    const off = { id: id.sold, available: false };
    for (const headers of [browser, staff, admin]) {
      const expected = headers === browser ? 401 : 403;
      assert.equal((await call(headers, 'GET', 'products/pharmacy/list')).status, expected);
      assert.equal((await call(headers, 'POST', 'products/pharmacy/availability', off)).status, expected);
    }
    // Everything else about products stays refused, including the administrator's own switches.
    for (const [method, path, body] of [['PUT', `products/publish/${id.sold}`], ['PUT', `products/live/${id.sold}`, { live: true }], ['POST', 'products/visibility', { ids: [id.draft], live: true }], ['PUT', `products/${id.sold}`, { price: 1 }],
      ['POST', 'products', { name: 'x' }], ['DELETE', `products/${id.sold}`], ['GET', 'products/catalogue'], ['POST', 'products/type', {}], ['POST', 'catalog-import/preview', {}], ['GET', 'auth/users']] as [string, string, object?][])
      assert.equal((await call(store, method, path, body)).status, 403, `${method} ${path}`);
    assert.equal((await call({ ...store, Origin: 'https://outside.invalid' }, 'POST', 'products/pharmacy/availability', off)).status, 403);
    assert.equal((await call(store, 'POST', 'products/pharmacy/availability?x=1', off)).status, 400);
    assert.deepEqual([(await product(shop, 'sold'))!.disabled, (await product(shop, 'sold'))!.price], [false, 20]);

    const changed = await call(store, 'POST', 'products/pharmacy/availability', off);
    assert.equal(changed.status, 200); assert.deepEqual(await changed.json(), { ...off, changed: true });
    assert.equal((await call(store, 'POST', 'products/pharmacy/availability', off)).status, 200);
    assert.equal((await call(store, 'POST', 'products/pharmacy/availability', { ...off, available: true })).status, 200);
    const draft = await call(store, 'POST', 'products/pharmacy/availability', { id: id.draft, available: true });
    assert.equal(draft.status, 409); assert.equal((await draft.json()).code, 'PRODUCT_UNAVAILABLE');

    // The switch that was sent twice is recorded once.
    // The staff activity log says who, which product and which way. It is written after the answer, so wait for it.
    const day = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10), log = async () => (await readActivityEntries(db, { from: day, to: day, limit: '50' })).items
      .filter(item => item.actorId === shop.pharmacy && item.area === 'products' && item.outcome === 'done');
    for (let attempt = 0; attempt < 50 && (await log()).length < 2; attempt++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual((await log()).map(item => [item.action, item.actorName, item.storeAccount, item.targets.map(target => target.label)]), [
      ['Turned a product back on', 'North pharmacy', true, ['Sunscreen lotion']], ['Turned a product off', 'North pharmacy', true, ['Sunscreen lotion']]]);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}));

test('staff pay counts stay the same when a pharmacy turns a product off and on', { skip: !uri }, () => withShop(async ({ db, admin, pharmacy, category }) => {
  await db.collection('stores').insertOne({ status: 'open' });
  const now = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10), range = { from: now, to: now };
  const created = await createCatalogProduct(db, { name: 'Counted cream', category: String(category), barcode: '', price: '10', stock: '1', productType: 'general' }, admin) as { _id: ObjectId };
  const mine = async () => { const { totals, people } = await readActivitySummary(db, range); return { live: totals.live, added: totals.added, again: totals.liveAgain ?? 0, by: people.find(person => person.id === admin)?.counts.live, pharmacy: people.find(person => person.id === pharmacy)?.counts.live ?? 0 }; };
  const before = await mine();
  await setPharmacyAvailability(db, { id: String(created._id), available: false }, pharmacy);
  assert.deepEqual(await mine(), before, 'turned off within 15 minutes by a pharmacy, it is not the adder\'s draft');
  await setPharmacyAvailability(db, { id: String(created._id), available: true }, pharmacy);
  assert.deepEqual(await mine(), { ...before, again: before.again + 1 }, 'put back on sale, not a new product');
}));

test('a turned-off product cannot be bought, sells again once on, and existing orders carry on', { skip: !uri }, () => withShop(async ({ db, admin, id }) => {
  await db.collection('stores').insertOne({ status: 'open' }); await migrateCommerce(db);
  const branchId = randomUUID(), revision = (await db.collection('growth_settings').findOne({ _id: 'order-routing' as never }))!.revision as number;
  const geometry = { type: 'Polygon' as const, coordinates: [[[55.8, 25.6], [56.1, 25.6], [56.1, 25.9], [55.8, 25.9], [55.8, 25.6]]] };
  const workspace = await createBranch(db, { revision, branch: { id: branchId, name: 'Delivering pharmacy', location: { latitude: 25.75, longitude: 55.95 }, areaIds: [], enabled: true }, login: { username: 'synthetic-delivering', password },
    zone: { id: randomUUID(), revision: 0, name: 'Synthetic area', active: true, color: '#2563eb', priority: 100, branches: [{ branchId, priority: 100 }], geometry, deliveryFeeMinor: 500, minimumOrderMinor: 0, estimatedMinutes: 45 } }, admin);
  const login = workspace.logins.find(item => item.username === 'synthetic-delivering')!.id;
  const staff: Staff = { id: login, role: 'user', name: 'Delivering pharmacy', username: 'synthetic-delivering', branchId, accountType: 'branch', cities: [] };
  const commerce = createCommerceService(async () => db), items = [{ productId: id.sold!, quantity: 1 }];
  const customer = { name: 'Synthetic', email: 'synthetic@example.invalid', mobile: '0501234567', emirate: 'Ras al-Khaimah', city: 'City A', address: 'Synthetic address', payment: 'cash', coordinates: { latitude: 25.75, longitude: 55.95 } };
  const stock = async () => (await db.collection('products').findOne({ _id: new ObjectId(id.sold) }))!.stock;
  const kept = await commerce.checkout({ customer, items, idempotencyKey: randomUUID() }), dropped = await commerce.checkout({ customer, items, idempotencyKey: randomUUID() });
  assert.equal(await stock(), 3);

  await setPharmacyAvailability(db, { id: id.sold, available: false }, login);
  await assert.rejects(commerce.quote({ customer, items }), { code: 'PRODUCT_UNAVAILABLE' });
  await assert.rejects(commerce.checkout({ customer, items, idempotencyKey: randomUUID() }), { code: 'PRODUCT_UNAVAILABLE' });
  assert.equal(await stock(), 3, 'a refused order takes no stock');
  // Orders already placed are packed or cancelled as usual, and a cancellation still returns its stock.
  await commerce.transition(kept.id, { status: 'confirmed', handledBy: 'Synthetic person' }, staff); await commerce.transition(kept.id, { status: 'packed', handledBy: 'Synthetic person' }, staff);
  // A pharmacy asks for a cancellation; an administrator makes it.
  await commerce.transition(dropped.id, { status: 'cancelled', cancelReason: 'out_of_stock', handledBy: 'Synthetic person' }, staff);
  await commerce.transition(dropped.id, { status: 'cancelled', cancelReason: 'out_of_stock' }, { id: admin, role: 'admin', name: 'Synthetic Admin', username: 'synthetic-admin', cities: [] });
  assert.equal(await stock(), 4);
  assert.equal((await db.collection('products').findOne({ _id: new ObjectId(id.sold) }))!.disabled, true, 'returned stock does not put it back on sale');

  await setPharmacyAvailability(db, { id: id.sold, available: true }, login);
  await commerce.checkout({ customer, items, idempotencyKey: randomUUID() });
  assert.equal(await stock(), 3);
}));
