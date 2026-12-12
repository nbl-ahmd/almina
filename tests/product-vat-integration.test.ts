import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import type { Express } from 'express';
import { createCatalogProduct } from '../apps/api/src/modules/catalog/creation';
import { updateProductInventory } from '../apps/api/src/modules/inventory/adjustments';
import { createCommerceService } from '../apps/api/src/modules/orders/commerce';
import { migrateCommerce } from '../scripts/migrations/commerce';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');
const require = createRequire(new URL('../backend/package.json', import.meta.url));
async function serve(app: Express, run: (url: string) => Promise<void>) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

test('product VAT changes only when someone saves a change, reaches checkout, and leaves past orders alone', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db(`almina_vat_test_${randomUUID().replaceAll('-', '')}`);
  const actor = String(new ObjectId()), category = new ObjectId();
  const { createLegacyApp } = require('./app.js');
  try {
    await db.collection('categories').insertOne({ _id: category, name: 'Synthetic category' });
    await db.collection('stores').insertOne({ status: 'open' });
    await migrateCommerce(db);
    // A document saved before the flag existed.
    const legacy = new ObjectId();
    await db.collection('products').insertOne({ _id: legacy, product_id: 'PD0001', name: 'Older item', category, barcode: '1', price: 105, stock: 5, sale: false });
    const saved = async (_id: ObjectId = legacy) => (await db.collection('products').findOne({ _id }))!;
    const update = (body: Record<string, unknown>, _id: ObjectId = legacy) => updateProductInventory(db, String(_id), body, actor);
    const commerce = createCommerceService(async () => db);
    const quoteTax = async () => (await commerce.quote({ items: [{ productId: String(legacy), quantity: 1 }], customer: { name: 'Synthetic', mobile: '0501234567', email: 'synthetic@example.invalid', emirate: 'Ras al-Khaimah', city: 'City A', address: 'Synthetic address', payment: 'cash' } })).taxMinor;

    // Saving other details, or "no VAT" again, does not add the field.
    await update({ name: 'Renamed' });
    assert.equal('vat' in await saved(), false);
    await update({ price: '105.00', vat: 'false' });
    assert.equal('vat' in await saved(), false);
    assert.equal(await quoteTax(), 0);
    const order = { orderId: 'OD1', status: 'confirmed', lineSnapshots: [{ productId: String(legacy), taxRateBps: 0, taxMinor: 0, unitPriceMinor: 10500 }], customer: { totalVat: 0 } };
    await db.collection('orders').insertOne({ ...order });

    await update({ vat: 'true' });
    assert.deepEqual([(await saved()).vat, (await saved()).price], [true, 105]);
    assert.equal(await quoteTax(), 500);
    // A later price edit that does not mention VAT keeps it.
    await update({ price: '210' });
    assert.deepEqual([(await saved()).vat, (await saved()).price, await quoteTax()], [true, 210, 1000]);
    // The offer price is what VAT is taken from while on sale.
    await update({ sale: 'true', salePrice: '21' });
    assert.deepEqual([(await saved()).vat, await quoteTax()], [true, 100]);
    await update({ vat: 'false' });
    assert.deepEqual([(await saved()).vat, (await saved()).price, (await saved()).salePrice, await quoteTax()], [false, 210, 21, 0]);
    for (const vat of ['TRUE', 'yes', 5]) await assert.rejects(update({ vat }), { code: 'INVALID_REQUEST' });
    assert.equal((await saved()).vat, false);
    assert.deepEqual(await db.collection('orders').findOne({ orderId: 'OD1' }, { projection: { _id: 0 } }), order);

    const body = { name: 'Created', category: String(category), barcode: '2', price: '10.50', stock: '1' };
    assert.equal((await createCatalogProduct(db, { ...body, vat: 'true' }, actor)).vat, true);
    assert.equal((await createCatalogProduct(db, { ...body, barcode: '3' }, actor)).vat, false);

    // The retained service: staff read VAT in the list but cannot change it.
    const tokens: Record<string, { id: string; role: string; cities: string[] }> = { ['a'.repeat(43)]: { id: actor, role: 'admin', cities: [] }, ['s'.repeat(43)]: { id: String(new ObjectId()), role: 'user', cities: [] } };
    const auth = { authenticate: async (value: string) => { const found = tokens[value]; if (!found) throw Object.assign(new Error('Expired'), { statusCode: 401 }); return found; } };
    await serve(createLegacyApp({ getCommerceDb: () => db, origins: ['http://localhost:3000'], development: true, auth }), async origin => {
      const headers = (token: string) => ({ Cookie: `almina_session=${token}`, origin: 'http://localhost:3000', 'x-csrf-protection': '1', 'content-type': 'application/json' });
      const admin = headers('a'.repeat(43)), staff = headers('s'.repeat(43));
      const put = (who: Record<string, string>, data: unknown) => fetch(`${origin}/api/products/${legacy}`, { method: 'PUT', headers: who, body: JSON.stringify(data) });
      assert.equal((await put(staff, { vat: true })).status, 403);
      assert.equal((await saved()).vat, false);
      assert.equal((await put(admin, { vat: true })).status, 200);
      assert.equal((await saved()).vat, true);
      const row = async (extra: Record<string, string>, who = staff) => {
        const response = await fetch(`${origin}/api/products/catalogue?q=Renamed`, { headers: { ...who, ...extra } });
        assert.equal(response.status, 200);
        return { vary: response.headers.get('vary') ?? '', item: (await response.json()).items[0] };
      };
      // An older website sends no header and must receive no new field.
      assert.equal('vat' in (await row({})).item, false);
      for (const who of [staff, admin]) {
        const result = await row({ 'x-catalog-vat': '1' }, who);
        assert.deepEqual(result.item.vat, { applies: true, amountMinor: 100, included: true });
        assert.match(result.vary, /x-catalog-vat/i);
      }
      // Without a commerce policy the list still opens, with the amount left blank.
      await db.collection('commerce_policies').deleteMany({});
      assert.deepEqual((await row({ 'x-catalog-vat': '1' })).item.vat, { applies: true, amountMinor: null, included: true });
    });
  } finally { await db.dropDatabase(); await client.close(); }
});
