import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { MongoClient, ObjectId, type Document, type Db, type Filter, type UpdateFilter, type UpdateOptions } from 'mongodb';
import { hash } from 'bcryptjs';
import { createLogger } from '@almina/config/logger';
import { checkoutInputSchema } from '@almina/contracts';
import { createApp } from '../apps/api/src/app.js';
import { createCommerceService, quoteHash } from '../apps/api/src/modules/orders/commerce.js';
import { orderDetailDto } from '../apps/api/src/modules/orders/dto.js';
import { saveTaxIssuers, vatReceipt } from '../apps/api/src/modules/orders/vat-receipts.js';
import { migrateCommerce } from '../scripts/migrations/commerce.js';
import { bootstrapRecovery } from '../scripts/migrations/recovery-bootstrap.js';
import { importRecoveryCatalog, parseRecoveryCatalog } from '../scripts/migrations/recovery-catalog.js';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');
const require = createRequire(import.meta.url);
const customer = { name: 'Synthetic', mobile: '0501234567', coordinates: { latitude: 25.78, longitude: 55.97 }, buildingname: 'Villa 1', email: 'synthetic@example.invalid',
  emirate: 'Ras al-Khaimah', city: 'City A', address: 'Synthetic address', payment: 'cash' };
const admin = { id: String(new ObjectId()), username: 'synthetic', name: 'Synthetic', role: 'admin' as const, cities: [] };
const browserHeaders = { Origin: 'http://localhost:3000', 'X-CSRF-Protection': '1', 'Content-Type': 'application/json' };
async function serve(app: ReturnType<typeof createApp>, run: (origin: string) => Promise<void>) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}

test('commerce against disposable real MongoDB replica set', { skip: !uri }, async t => {
  // Tests refuse non-loopback hosts, credentials or database names from callers.
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = new MongoClient(uri!, { serverSelectionTimeoutMS: 3000 });
  await client.connect();
  const dbName = `almina_commerce_test_${randomUUID().replaceAll('-', '')}`;
  const db = client.db(dbName);
  const commerce = createCommerceService(async () => db);
  const category = new ObjectId();
  async function product(stock: number, extra: Document = {}) {
    const _id = new ObjectId();
    await db.collection('products').insertOne({ _id, product_id: `PD${Date.now()}`, name: 'Original fixture', category,
      barcode: '123', stock, price: 10.5, sale: true, salePrice: 10, vat: true, ...extra });
    return String(_id);
  }
  function intent(productId: string, quantity = 1) { return { customer, items: [{ productId, quantity }], idempotencyKey: randomUUID() }; }
  try {
    await db.collection('stores').insertOne({ status: 'open' });
    await t.test('empty database recovery is closed, idempotent and refuses populated databases', async () => {
      const recovery = client.db(dbName + '_recovery');
      const options = { username: 'recovery-admin', name: 'Recovery Admin', password: 'synthetic-recovery-password', orderNumberFloor: 900000 };
      try {
        assert.deepEqual(await bootstrapRecovery(recovery, options), { created: true, store: 'closed' });
        assert.equal(await recovery.collection('users').countDocuments(), 1);
        assert.equal((await recovery.collection('stores').findOne())!.status, 'closed');
        assert.equal((await recovery.collection('commerce_counters').findOne())!.value, 900000);
        assert.deepEqual(await bootstrapRecovery(recovery, options), { created: false, store: 'unchanged' });
        assert.equal(await recovery.collection('users').countDocuments(), 1);
        await assert.rejects(bootstrapRecovery(recovery, { ...options, orderNumberFloor: 910000 }));
        await assert.rejects(bootstrapRecovery(db, options));
        const rows = [{ product_id: 'PD_RECOVERY_001', name: 'Synthetic care', category: 'Care', barcode: '123',
          price: '25.00', vat: true, cloudinaryImages: ['https://res.cloudinary.com/synthetic/image/upload/v1/care.webp'] }];
        assert.equal((await importRecoveryCatalog(recovery, rows, 'synthetic'))!.created, 1);
        const imported = (await recovery.collection('products').findOne())!;
        assert.equal(imported.stock, 0); assert.equal(imported.disabled, true);
        assert.equal((await recovery.collection('categories').findOne())!.disabled, true);
        await recovery.collection('products').updateOne({ _id: imported._id }, { $set: { stock: 7 } });
        assert.equal((await importRecoveryCatalog(recovery, rows, 'synthetic'))!.replayed, true);
        assert.equal((await recovery.collection('products').findOne())!.stock, 7);
        await assert.rejects(importRecoveryCatalog(recovery, [{ ...rows[0], name: 'Conflicting name' }], 'synthetic'));
        await assert.rejects(importRecoveryCatalog(recovery, [rows[0], { ...rows[0], product_id: 'PD_OTHER' }], 'synthetic'));
        assert.equal(await recovery.collection('products').countDocuments(), 1);
        assert.throws(() => parseRecoveryCatalog([{ ...rows[0], price: '1.001' }], 'synthetic'));
        assert.throws(() => parseRecoveryCatalog([{ ...rows[0], cloudinaryImages: ['https://res.cloudinary.com/other/image/upload/care.webp'] }], 'synthetic'));
        await recovery.collection('stores').updateOne({}, { $set: { status: 'open' } });
        await assert.rejects(importRecoveryCatalog(recovery, [{ ...rows[0], product_id: 'PD_OTHER' }], 'synthetic'));
      } finally { await recovery.dropDatabase(); }
    });
    await db.collection('categories').insertOne({ _id: category, name: 'Fixture' });
    await migrateCommerce(db);

    await t.test('both retained and versioned quote/checkout paths enforce the shared serviceability rule',async()=>{
      const id=await product(3),input=intent(id),beforeOrders=await db.collection('orders').countDocuments();
      await db.collection('growth_settings').insertOne({_id:'serviceability' as never,active:true,emirates:['Ras al-Khaimah'],blockedCities:['City A'],notes:'Synthetic area temporarily excluded.'});
      const {createLegacyApp}=require('../backend/app.js');
      const legacy=createLegacyApp({getCommerceDb:()=>db,origins:[browserHeaders.Origin],development:true,auth:{authenticate:async()=>admin}});
      try{
        await serve(legacy,async origin=>{
          for(const path of ['/api/orders/quote','/api/orders','/api/v1/checkout/quote','/api/v1/checkout']){
            const response=await fetch(origin+path,{method:'POST',headers:browserHeaders,body:JSON.stringify(path.endsWith('/quote')?{customer:input.customer,items:input.items}:input)});
            assert.equal(response.status,422,path);
            assert.ok(JSON.stringify(await response.json()).includes('ADDRESS_NOT_SERVICEABLE'),path);
          }
          await db.collection('growth_settings').updateOne({_id:'serviceability' as never},{$set:{active:false}});
          assert.equal((await fetch(origin+'/api/orders/quote',{method:'POST',headers:browserHeaders,body:JSON.stringify({customer:input.customer,items:input.items})})).status,200);
        });
        assert.equal((await db.collection('products').findOne({_id:new ObjectId(id)}))!.stock,3);
        assert.equal(await db.collection('orders').countDocuments(),beforeOrders);
      }finally{await db.collection('growth_settings').deleteOne({_id:'serviceability' as never});}
    });

    await t.test('closed store, missing policy and unseeded counter fail closed without partial writes', async () => {
      const productId = await product(2);
      const input = intent(productId);
      await db.collection('stores').updateOne({}, { $set: { status: 'closed' } });
      await assert.rejects(commerce.checkout(input), { code: 'COMMERCE_UNAVAILABLE' });
      await db.collection('stores').updateOne({}, { $set: { status: 'open' } });
      await db.collection('commerce_policies').updateOne({}, { $set: { active: false } });
      await assert.rejects(commerce.checkout(input), { code: 'COMMERCE_UNAVAILABLE' });
      await db.collection('commerce_policies').updateOne({}, { $set: { active: true } });
      await db.collection('commerce_counters').updateOne({}, { $set: { ready: false } });
      await assert.rejects(commerce.checkout(input), { code: 'COMMERCE_UNAVAILABLE' });
      await db.collection('commerce_counters').updateOne({}, { $set: { ready: true } });
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 2);
      assert.equal(await db.collection('orders').countDocuments(), 0);
      assert.equal(await db.collection('checkout_requests').countDocuments(), 0);
    });

    await t.test('checkout opt-ins are recorded once per placed order, outside the fingerprint, and never withdraw', async () => {
      const productId = await product(5);
      const plain = intent(productId);
      await commerce.checkout(plain);
      assert.equal(await db.collection('customer_consents').countDocuments(), 0, 'unticked boxes record nothing');
      const ticked = { ...intent(productId), marketingConsent: { email: true, whatsapp: true } };
      const order = await commerce.checkout(ticked);
      const replay = await commerce.checkout(ticked);
      assert.equal(replay.replayed, true);
      // Ticking a box is not part of the order: the same request without it replays the same order.
      assert.equal((await commerce.checkout({ ...ticked, marketingConsent: { email: false, whatsapp: false } })).id, order.id);
      const ledger = await db.collection('customer_consents').find({}).toArray();
      assert.deepEqual(ledger.map(entry => [entry.subject, entry.granted, entry.source, entry.orderId]).sort(), [['email', true, 'checkout', order.orderId], ['whatsapp', true, 'checkout', order.orderId]]);
      assert.equal(ledger.find(entry => entry.subject === 'whatsapp')!.address, '971501234567');
      const contact = await db.collection('marketing_contacts').findOne({ email: 'synthetic@example.invalid' });
      assert.equal(contact!.active, true); assert.equal(contact!.list, 'checkout');
      assert.equal((await db.collection<{ _id: string; active: boolean }>('whatsapp_contacts').findOne({ _id: '971501234567' }))!.active, true);
      // A later order with the boxes unticked leaves the earlier choice alone; ticking again adds no duplicate evidence.
      await commerce.checkout(intent(productId));
      await commerce.checkout({ ...intent(productId), marketingConsent: { email: true, whatsapp: true } });
      assert.equal(await db.collection('customer_consents').countDocuments(), 2);
      assert.equal((await db.collection('marketing_contacts').findOne({ email: 'synthetic@example.invalid' }))!.active, true);
      // Wholesale orders never carry consent, and a consent failure can never undo an order (covered by the try/catch).
    });

    await t.test('once switched on, a new retail order needs a UAE mobile, a pin in the UAE and a building', async () => {
      const productId = await product(10), base = intent(productId);
      const { coordinates: _pin, buildingname: _building, ...bare } = customer; void _pin; void _building;
      const stock = async () => (await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock;
      // Switched off, an order from the older web (no pin, no building) is still accepted.
      await commerce.checkout({ ...intent(productId), customer: bare });
      const before = await stock();
      process.env.CHECKOUT_REQUIRE_DETAILS = 'true';
      try {
        for (const [change, code] of [[{ coordinates: undefined }, 'DELIVERY_LOCATION_REQUIRED'], [{ coordinates: { latitude: 19.07, longitude: 72.87 } }, 'DELIVERY_LOCATION_REQUIRED'],
          [{ buildingname: '' }, 'INVALID_REQUEST']] as const) {
          const refused = { ...base, idempotencyKey: randomUUID(), customer: { ...customer, ...change } };
          await assert.rejects(commerce.checkout(refused), { code });
          await assert.rejects(commerce.quote({ customer: refused.customer, items: refused.items }), { code });
        }
        await assert.rejects(commerce.checkout({ ...base, customer: { ...customer, mobile: '+919876543210' } }), { code: 'INVALID_REQUEST' });
        assert.equal(await stock(), before);
        const placed = await commerce.checkout({ ...intent(productId), customer: { ...customer, whatsapp: '+91 98765 43210' } });
        const order = (await db.collection('orders').findOne({ orderId: placed.orderId }))!;
        assert.equal(order.customer.whatsapp, '+919876543210');
        // Staff open the map from the stored link even when the browser sent only the pin.
        assert.equal(order.customer.maplink, 'https://www.google.com/maps/search/?api=1&query=25.78,55.97');
      } finally { delete process.env.CHECKOUT_REQUIRE_DETAILS; }
    });

    await t.test('orders keep numbers as E.164; unreadable numbers are refused for new orders but never lose a saved retry', async () => {
      const productId = await product(10);
      const stored = async (orderId: string) => (await db.collection('orders').findOne({ orderId }))!.customer;
      const local = { ...intent(productId), customer: { ...customer, mobile: '050 123 4567', whatsapp: '+91 98765 43210' } };
      const placed = await commerce.checkout(local);
      assert.equal((await stored(placed.orderId)).mobile, '+971501234567');
      assert.equal((await stored(placed.orderId)).whatsapp, '+919876543210');
      // The request is fingerprinted as sent, so the identical retry still replays.
      assert.equal((await commerce.checkout(local)).replayed, true);
      const same = await commerce.checkout({ ...intent(productId), customer: { ...customer, whatsapp: '+971 50 123 4567' } });
      assert.equal('whatsapp' in await stored(same.orderId), false);
      // No country code: a new order is refused before any stock or receipt changes.
      const before = (await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock;
      const unclear = { ...intent(productId), customer: { ...customer, mobile: '9876543210' } };
      process.env.CHECKOUT_REQUIRE_DETAILS = 'true';
      await assert.rejects(commerce.checkout(unclear), { code: 'INVALID_REQUEST' });
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, before);
      // The same shape accepted before this rule, already placed, replays instead of failing.
      await db.collection('checkout_requests').insertOne({ _id: createHash('sha256').update(unclear.idempotencyKey).digest('hex') as never,
        fingerprint: createHash('sha256').update(JSON.stringify({ customer: checkoutInputSchema.parse(unclear).customer, items: unclear.items })).digest('hex'),
        orderId: (await db.collection('orders').findOne({ orderId: placed.orderId }))!._id, createdAt: new Date() });
      assert.equal((await commerce.checkout(unclear)).replayed, true);
      delete process.env.CHECKOUT_REQUIRE_DETAILS;
    });

    await t.test('a consented browser block queues one server-side Meta purchase after the commit, outside the fingerprint, and only while switched on', async () => {
      const productId = await product(6), jobs = db.collection('meta_purchase_jobs');
      const signal = { eventId: '12345678-1234-4234-8234-123456789abc', fbp: 'fb.1.1700000000000.123456789', fbc: 'not-a-click-id' };
      const base = { ...intent(productId), metaSignal: signal };
      delete process.env.META_CAPI_ENABLED;
      await commerce.checkout(base, undefined, undefined, undefined, { ip: '203.0.113.9', userAgent: 'synthetic-agent' });
      assert.equal(await jobs.countDocuments(), 0, 'switched off: nothing is queued');
      process.env.META_CAPI_ENABLED = 'true';
      try {
        await commerce.checkout(intent(productId));
        assert.equal(await jobs.countDocuments(), 0, 'no browser block (no permission): nothing is queued');
        await commerce.checkout({ ...intent(productId), metaSignal: { eventId: 'not-a-uuid' } });
        assert.equal(await jobs.countDocuments(), 0, 'a malformed block is dropped, and the order still succeeds');
        const live = { ...intent(productId), metaSignal: signal };
        const placed = await commerce.checkout(live, undefined, undefined, undefined, { ip: '203.0.113.9', userAgent: 'synthetic-agent' });
        const job = (await jobs.findOne({ _id: `meta:${placed.id}` as never }))!;
        assert.equal(job.eventId, signal.eventId); assert.equal(job.fbp, signal.fbp); assert.equal(job.fbc, undefined, 'an invalid click id is dropped');
        assert.equal(job.ip, '203.0.113.9'); assert.equal(job.state, 'pending'); assert.ok(job.expiresAt instanceof Date);
        assert.equal(String(job.orderId), placed.id);
        const stored = (await db.collection('orders').findOne({ _id: new ObjectId(placed.id) }))!;
        assert.equal(JSON.stringify(stored).includes('203.0.113.9'), false, 'the address is never stored on the order');
        // A retry with a different block replays the same order and queues nothing more.
        const replay = await commerce.checkout({ ...live, metaSignal: { eventId: '87654321-4321-4234-8234-123456789abc' } }, undefined, undefined, undefined, { ip: '198.51.100.1' });
        assert.equal(replay.id, placed.id); assert.equal(replay.replayed, true); assert.equal(await jobs.countDocuments(), 1);
      } finally { delete process.env.META_CAPI_ENABLED; }
    });

    await t.test('changed quotes require review before writes and committed retries survive repricing', async () => {
      const productId = await product(3);
      const input = intent(productId);
      const quoteInput = { customer: input.customer, items: input.items };
      const acceptedQuoteHash = quoteHash(await commerce.quote(quoteInput));
      await db.collection('products').updateOne({ _id: new ObjectId(productId) }, { $set: { salePrice: 10.25 } });
      const before = await db.collection('orders').countDocuments();
      const receipts = await db.collection('checkout_requests').countDocuments();
      await assert.rejects(commerce.checkout({ ...input, acceptedQuoteHash }), { code: 'PRICE_CHANGED' });
      assert.equal(await db.collection('orders').countDocuments(), before);
      assert.equal(await db.collection('checkout_requests').countDocuments(), receipts);
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 3);
      const reviewed = { ...input, acceptedQuoteHash: quoteHash(await commerce.quote(quoteInput)) };
      const order = await commerce.checkout(reviewed);
      await db.collection('products').updateOne({ _id: new ObjectId(productId) }, { $set: { salePrice: 10.1 } });
      const replay = await commerce.checkout(reviewed);
      assert.equal(replay!.id, order!.id);
      assert.equal(replay!.replayed, true);
      assert.deepEqual(replay!.totals, order!.totals);
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 2);
    });

    await t.test('concurrent checkout never oversells and order numbers remain unique', async () => {
      const productId = await product(3);
      const outcomes = await Promise.allSettled(Array.from({ length: 12 }, () => commerce.checkout(intent(productId))));
      const successes = outcomes.filter(outcome => outcome.status === 'fulfilled');
      assert.equal(successes.length, 3);
      for (const outcome of outcomes) if (outcome.status === 'rejected') assert.equal(outcome.reason.code, 'INSUFFICIENT_STOCK');
      const persisted = await db.collection('orders').find({ 'lines.productId': productId }).toArray();
      assert.equal(persisted.length, 3); assert.equal(new Set(persisted.map(order => order.orderId)).size, 3);
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 0);
    });

    await t.test('simultaneous duplicate requests commit once; changed payload rejects and committed totals survive catalog edits', async () => {
      const productId = await product(10);
      const input = intent(productId, 2);
      const results = await Promise.all(Array.from({ length: 8 }, () => commerce.checkout(input)));
      assert.equal(new Set(results.map(result => result!.id)).size, 1);
      assert.equal(results.filter(result => result!.replayed === false).length, 1);
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 8);
      await assert.rejects(commerce.checkout({ ...input, items: [{ productId, quantity: 1 }] }), { code: 'IDEMPOTENCY_CONFLICT' });
      await db.collection('products').updateOne({ _id: new ObjectId(productId) }, { $set: { price: 100, salePrice: 90, name: 'Changed fixture', disabled: true } });
      const replay = await commerce.checkout(input); assert.equal(replay!.totals.totalMinor, 2000);
      const doc = (await db.collection('orders').findOne({ _id: new ObjectId(replay!.id) }))!;
      assert.equal(orderDetailDto(doc).lines![0]!.name, 'Original fixture');
      assert.equal(replay!.createdAt, doc.createdAt.toISOString());
      assert.ok(results.every(result => result!.createdAt === replay!.createdAt));
      assert.equal(await db.collection('order_outbox').countDocuments({ orderId: doc._id }), 1);
    });

    await t.test('insufficient/invalid/disabled/unpublished products and disabled categories cause no order or stock effects', async () => {
      const enough = await product(2);
      const scarce = await product(0);
      const before = await db.collection('orders').countDocuments();
      await assert.rejects(commerce.checkout({ ...intent(enough), items: [{ productId: enough, quantity: 1 }, { productId: scarce, quantity: 1 }] }), { code: 'INSUFFICIENT_STOCK' });
      await assert.rejects(commerce.checkout(intent(String(new ObjectId()))), { code: 'PRODUCT_UNAVAILABLE' });
      for (const extra of [{ disabled: true }, { published: false }, { active: false }]) {
        await assert.rejects(commerce.checkout(intent(await product(2, extra))), { code: 'PRODUCT_UNAVAILABLE' });
      }
      await db.collection('categories').updateOne({ _id: category }, { $set: { disabled: true } });
      await assert.rejects(commerce.checkout(intent(enough)), { code: 'PRODUCT_UNAVAILABLE' });
      await db.collection('categories').updateOne({ _id: category }, { $unset: { disabled: '' } });
      assert.equal(await db.collection('orders').countDocuments(), before);
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(enough) }))!.stock, 2);
    });

    await t.test('a conditional stock failure after the first decrement aborts the entire transaction', async () => {
      const first = await product(2); const second = await product(2);
      const faultDb = { client: db.client, collection(name: string) {
        const collection = db.collection(name);
        if (name !== 'products') return collection;
        return { find: collection.find.bind(collection),
          updateOne: async (filter: Filter<Document>, update: UpdateFilter<Document>, options: UpdateOptions) => {
            if (String(filter._id) === second) return { modifiedCount: 0 };
            return collection.updateOne(filter, update, options);
          } };
      } } as unknown as Db;
      const input = { ...intent(first), items: [{ productId: first, quantity: 1 }, { productId: second, quantity: 1 }] };
      const count = await db.collection('orders').countDocuments();
      await assert.rejects(createCommerceService(async () => faultDb).checkout(input), { code: 'INSUFFICIENT_STOCK' });
      assert.equal(await db.collection('orders').countDocuments(), count);
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(first) }))!.stock, 2);
      assert.ok(await commerce.checkout(input));
    });

    await t.test('persistence failure after stock decrement rolls back all stock, counter and idempotency writes', async () => {
      const p1 = await product(2); const p2 = await product(2);
      const input = { ...intent(p1), items: [{ productId: p1, quantity: 1 }, { productId: p2, quantity: 1 }] };
      const before = await db.collection('commerce_counters').findOne({});
      const receipts = await db.collection('checkout_requests').countDocuments();
      await db.command({ collMod: 'orders', validator: { forcedTestRejection: { $exists: true } }, validationLevel: 'strict' });
      try { await assert.rejects(commerce.checkout(input)); }
      finally { await db.command({ collMod: 'orders', validator: {} }); }
      for (const id of [p1, p2]) assert.equal((await db.collection('products').findOne({ _id: new ObjectId(id) }))!.stock, 2);
      assert.equal((await db.collection('commerce_counters').findOne({}))!.value, before!.value);
      assert.equal(await db.collection('checkout_requests').countDocuments(), receipts);
      assert.ok(await commerce.checkout(input)); // Aborted attempt did not consume its key.
    });

    await t.test('every step names who did it; a shared store login must type a name', async () => {
      const productId = await product(5);
      const order = (await commerce.checkout(intent(productId, 1)))!;
      const store = { ...admin, id: String(new ObjectId()), username: 'store', name: 'Store', role: 'user' as const, accountType: 'branch' as const, branchId: randomUUID() };
      // A branch login is shared between people, so it cannot confirm anonymously.
      await assert.rejects(commerce.transition(order.id, { status: 'confirmed' }, { ...admin, accountType: 'branch' as const, role: 'user' as const }), { status: 400 });
      await commerce.transition(order.id, { status: 'confirmed', handledBy: 'Sara Ali' }, admin);
      await commerce.transition(order.id, { status: 'packed' }, admin);
      const doc = (await db.collection('orders').findOne({ _id: new ObjectId(order.id) }))!;
      const history = doc.statusHistory.filter((event: Document) => ['confirmed', 'packed'].includes(event.status));
      // The typed name is kept; a personal account that leaves it out is recorded under its own name.
      assert.deepEqual(history.map((event: Document) => event.handledBy), ['Sara Ali', 'Synthetic']);
      void store;
    });
    await t.test('staff can only ask to cancel; an administrator approves or declines, and the customer is emailed once', async () => {
      const productId = await product(5);
      const order = (await commerce.checkout(intent(productId, 1)))!;
      const staff = { ...admin, id: String(new ObjectId()), role: 'user' as const, cities: ['City A'] };
      const stock = async () => (await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock;
      const jobs = () => db.collection('order_outbox').countDocuments({ orderId: new ObjectId(order.id), type: 'cancellation' });
      // A cancellation always needs a reason, and only a reason belongs with a cancellation.
      await assert.rejects(commerce.transition(order.id, { status: 'cancelled' }, admin), { status: 400 });
      await assert.rejects(commerce.transition(order.id, { status: 'cancelled', cancelReason: 'not-a-reason' }, admin), { status: 400 });
      await assert.rejects(commerce.transition(order.id, { status: 'confirmed', cancelReason: 'out_of_stock' }, admin), { status: 400 });
      // Staff request: nothing is cancelled, restocked or sent; repeating it changes nothing.
      assert.deepEqual(await commerce.transition(order.id, { status: 'cancelled', cancelReason: 'out_of_stock', cancelNote: 'Back next week', handledBy: 'Sara Ali' }, staff), { status: 'pending', cancellationRequested: true });
      await commerce.transition(order.id, { status: 'cancelled', cancelReason: 'other', handledBy: 'Someone Else' }, staff);
      let doc = (await db.collection('orders').findOne({ _id: new ObjectId(order.id) }))!;
      assert.equal(doc.status, 'pending'); assert.equal(doc.cancellationRequest.state, 'pending'); assert.equal(doc.cancellationRequest.reason, 'out_of_stock'); assert.equal(doc.cancellationRequest.handledBy, 'Sara Ali');
      assert.equal(await stock(), 4); assert.equal(await jobs(), 0);
      // While it waits, the order cannot move on, and staff cannot decide it themselves.
      await assert.rejects(commerce.transition(order.id, { status: 'confirmed', handledBy: 'Sara Ali' }, staff), { code: 'INVALID_TRANSITION' });
      await assert.rejects(commerce.declineCancellation(order.id, { handledBy: 'Sara Ali' }, staff), { status: 403 });
      // Declined: the order carries on, and staff may ask again later.
      await commerce.declineCancellation(order.id, { handledBy: 'Owner Name' }, admin);
      doc = (await db.collection('orders').findOne({ _id: new ObjectId(order.id) }))!;
      assert.equal(doc.cancellationRequest.state, 'declined'); assert.equal(doc.cancellationRequest.decidedBy, 'Owner Name');
      await commerce.transition(order.id, { status: 'confirmed', handledBy: 'Sara Ali' }, staff);
      await commerce.transition(order.id, { status: 'cancelled', cancelReason: 'unreachable', handledBy: 'Sara Ali' }, staff);
      assert.equal((await db.collection('orders').findOne({ _id: new ObjectId(order.id) }))!.cancellationRequest.state, 'pending');
      // Approved: the administrator cancels. Stock returns, the reason, requester and approver are kept, one email is queued, repeats add nothing.
      await commerce.transition(order.id, { status: 'cancelled', cancelReason: 'unreachable', handledBy: 'Owner Name' }, admin);
      await commerce.transition(order.id, { status: 'cancelled', cancelReason: 'other', handledBy: 'Owner Name' }, admin);
      doc = (await db.collection('orders').findOne({ _id: new ObjectId(order.id) }))!;
      assert.equal(doc.status, 'cancelled'); assert.equal(await stock(), 5); assert.equal(await jobs(), 1);
      assert.equal(doc.cancellationRequest.state, 'approved');
      assert.equal(doc.cancellation.reason, 'unreachable'); assert.equal(doc.cancellation.handledBy, 'Owner Name'); assert.equal(doc.cancellation.requestedBy, 'Sara Ali');
      assert.equal(doc.statusHistory.at(-1).handledBy, 'Owner Name');
    });
    await t.test('cancellation restores once, races safely with dispatch, blocks after dispatch and enforces city RBAC', async () => {
      const productId = await product(5);
      const input = intent(productId, 2);
      const order = (await commerce.checkout(input))!;
      await assert.rejects(commerce.transition(order.id, { status: 'cancelled', cancelReason: 'other' }, { ...admin, role: 'user', cities: ['City B'] }), { status: 404 });
      await Promise.all(Array.from({ length: 8 }, () => commerce.transition(order.id, { status: 'cancelled', cancelReason: 'other' }, admin)));
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 5);
      const doc = (await db.collection('orders').findOne({ _id: new ObjectId(order.id) }))!;
      assert.equal(doc.statusHistory.filter((event: Document) => event.status === 'cancelled').length, 1);
      assert.equal((await commerce.checkout(input))!.status, 'cancelled');
      await assert.rejects(commerce.transition(order.id, { status: 'confirmed' }, admin), { code: 'INVALID_TRANSITION' });
      const race = (await commerce.checkout(intent(productId)))!;
      const results = await Promise.allSettled([
        commerce.transition(race.id, { status: 'cancelled', cancelReason: 'other' }, admin),
        commerce.transition(race.id, { status: 'dispatched', billno: '12345', billamount: 10 }, admin, true),
      ]);
      assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
      const raced = (await db.collection('orders').findOne({ _id: new ObjectId(race.id) }))!;
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, raced.status === 'cancelled' ? 5 : 4);
      const dispatched = (await commerce.checkout(intent(productId)))!;
      await assert.rejects(commerce.transition(dispatched.id, { status: 'dispatched' }, admin), { code: 'INVALID_TRANSITION' });
      await commerce.transition(dispatched.id, { status: 'confirmed' }, admin);
      await commerce.transition(dispatched.id, { status: 'packed' }, admin);
      await assert.rejects(commerce.transition(dispatched.id, { status: 'dispatched', billno: '12345', billamount: 1 }, admin), { code: 'INVALID_REQUEST' });
      // A shared store login must say who dispatched; the name is kept on the order and its history step.
      const store = { ...admin, role: 'user' as const, accountType: 'branch' as const };
      await assert.rejects(commerce.transition(dispatched.id, { status: 'dispatched', billno: '12345', billamount: 10 }, store, true), { code: 'INVALID_REQUEST' });
      await assert.rejects(commerce.transition(dispatched.id, { status: 'dispatched', billno: '12345', billamount: 10, handledBy: '<script>' }, store, true), { code: 'INVALID_REQUEST' });
      await commerce.transition(dispatched.id, { status: 'dispatched', billno: '12345', billamount: 10, handledBy: 'Amal K.' }, admin);
      const handled = (await db.collection('orders').findOne({ _id: new ObjectId(dispatched.id) }))!;
      assert.equal(handled.handledBy, 'Amal K.'); assert.equal(handled.statusHistory.at(-1).handledBy, 'Amal K.');
      // The receipt reads what the real dispatch wrote: the bill number, its time and the order's own totals.
      await saveTaxIssuers(db, { revision: 0, defaultIssuer: { legalName: 'Synthetic Default Pharmacy LLC', address: 'Unit 3, Synthetic Street, Ras Al Khaimah', trn: '100000000000003' }, branches: [] }, admin.id);
      const receipt = await vatReceipt(db, { _id: new ObjectId(dispatched.id) });
      assert.equal(receipt.taxInvoiceNumber, '12345'); assert.equal(receipt.issuer.trn, '100000000000003'); assert.equal(receipt.totalMinor, 1000);
      assert.ok(receipt.dispatchedAt); assert.equal(receipt.netMinor + receipt.taxMinor + receipt.deliveryFeeMinor, receipt.totalMinor);
      // The invoice fields exist on what a real checkout stores.
      assert.ok(receipt.lines.every(line => line.unitPriceMinor !== undefined && line.discountMinor !== undefined && line.unitPriceMinor * line.quantity - line.discountMinor === (receipt.vatMode === 'inclusive' ? line.grossMinor : line.netMinor)));
      await assert.rejects(commerce.transition(dispatched.id, { status: 'cancelled', cancelReason: 'other' }, admin), { code: 'INVALID_TRANSITION' });
      await assert.rejects(commerce.transition(dispatched.id, { status: 'refunded' }, { ...admin, role: 'user', cities: ['City A'] }), { status: 403 });
      await commerce.transition(dispatched.id, { status: 'refunded' }, admin);
      // Refund records workflow state for delivery payment; it never assumes goods returned to stock.
      assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, raced.status === 'cancelled' ? 4 : 3);
    });

    await t.test('migration reruns preserve historical totals, missing products, contradictory flags and counter high water', async () => {
      const historical = { _id: new ObjectId(), orderId: 'OD8000', customer: { totalAmount: 12.34, totalVat: 9 },
        canceled: true, dispatched: false, cartItems: [{ _id: new ObjectId(), quantity: 1 }] };
      await db.collection('orders').insertOne(historical);
      await db.collection('orders').insertOne({ orderId: 'OD7000', canceled: true, dispatched: true });
      await migrateCommerce(db); await migrateCommerce(db);
      const migrated = (await db.collection('orders').findOne({ _id: historical._id }))!;
      assert.deepEqual(migrated.customer, historical.customer); assert.deepEqual(migrated.cartItems, historical.cartItems);
      assert.equal(migrated.lines, undefined); assert.equal(migrated.status, 'cancelled');
      assert.equal(orderDetailDto(migrated).snapshotAvailable, false);
      assert.equal((await db.collection('orders').findOne({ orderId: 'OD7000' }))!.status, 'legacy_conflict');
      const fresh = (await commerce.checkout(intent(await product(2))))!;
      assert.equal(fresh.orderId, 'OD8001');
      await migrateCommerce(db);
      assert.equal((await db.collection('commerce_counters').findOne({}))!.value, 8001);
      const historicalPending = { orderId: 'OD6000', customer, cartItems: [{ _id: new ObjectId(), quantity: 99 }] };
      const inserted = await db.collection('orders').insertOne(historicalPending);
      await commerce.transition(String(inserted.insertedId), { status: 'cancelled', cancelReason: 'other' }, admin);
      // Unknown historical stock effects never prevent a safe flag-only cancellation or trigger a guessed restock.
      assert.equal((await db.collection('orders').findOne({ _id: inserted.insertedId }))!.status, 'cancelled');
    });

    await t.test('VAT receipt routes: admin-only issuer settings and branch-scoped staff receipts over HTTP', async () => {
      const north = randomUUID(), south = randomUUID(), password = await hash('synthetic-password', 4);
      await db.collection<Document & { _id: string }>('growth_settings').updateOne({ _id: 'order-routing' }, { $setOnInsert: { revision: 0, active: false, fallbackBranchId: null } }, { upsert: true });
      await db.collection<Document & { _id: string }>('growth_settings').updateOne({ _id: 'order-routing' }, { $push: { branches: { $each: [{ id: north, name: 'Receipt North ' + north.slice(0, 6), enabled: true, areaIds: [] }, { id: south, name: 'Receipt South ' + south.slice(0, 6), enabled: true, areaIds: [] }] } } as never });
      await db.collection('users').insertMany([{ username: 'receipt-north', name: 'North', role: 'user', cities: [], branchId: north, password }, { username: 'receipt-south', name: 'South', role: 'user', cities: [], branchId: south, password }]);
      const productId = await product(10), order = (await commerce.checkout(intent(productId)))!;
      await commerce.transition(order.id, { status: 'confirmed' }, admin); await commerce.transition(order.id, { status: 'packed' }, admin);
      await commerce.transition(order.id, { status: 'dispatched', billno: '67890', billamount: 10 }, admin);
      await db.collection('orders').updateOne({ _id: new ObjectId(order.id) }, { $set: { branchRouting: { branchId: north } } });
      const app = createApp({ database: { mode: 'enabled', checkReadiness: async () => true }, getDb: async () => db,
        logger: createLogger({ service: 'api', environment: 'development', write: () => undefined }), webOrigin: browserHeaders.Origin, development: true });
      await serve(app, async origin => {
        const signIn = async (username: string) => { const response = await fetch(`${origin}/api/v1/auth/login`, { method: 'POST', headers: browserHeaders, body: JSON.stringify({ username, password: 'synthetic-password' }) }); assert.equal(response.status, 200, username); return response.headers.get('set-cookie')!.split(';')[0]!; };
        const northCookie = await signIn('receipt-north'), southCookie = await signIn('receipt-south');
        // Removed again below: a later case creates this administrator itself.
        await db.collection('users').insertOne({ _id: new ObjectId(admin.id), username: admin.username, name: admin.name, role: 'admin', cities: [], password });
        const adminCookie = await signIn(admin.username);
        const current = (await (await fetch(`${origin}/api/v1/admin/tax-issuers`, { headers: { ...browserHeaders, Cookie: northCookie } })).status);
        assert.equal(current, 403);
        assert.equal((await fetch(`${origin}/api/v1/admin/tax-issuers`, { method: 'PUT', headers: { ...browserHeaders, Cookie: northCookie }, body: JSON.stringify({ revision: 0, defaultIssuer: null, branches: [] }) })).status, 403);
        assert.equal((await fetch(`${origin}/api/v1/admin/tax-issuers`, { headers: browserHeaders })).status, 401);
        const settings = await db.collection<Document & { _id: string }>('growth_settings').findOne({ _id: 'tax-issuers' });
        const put = await fetch(`${origin}/api/v1/admin/tax-issuers`, { method: 'PUT', headers: { ...browserHeaders, Cookie: adminCookie }, body: JSON.stringify({ revision: settings?.revision ?? 0, defaultIssuer: null, branches: [{ legalName: 'Synthetic North Pharmacy LLC', address: 'Unit 1, Synthetic Street, Ras Al Khaimah', trn: '100000000000001', branchId: north }] }) });
        assert.equal(put.status, 200);
        const saveAsAdmin = await fetch(`${origin}/api/v1/admin/tax-issuers`, { headers: { ...browserHeaders, Cookie: adminCookie } }); assert.equal(saveAsAdmin.status, 200);
        // Review request settings are admin-only too, and the PUT is not swallowed by the read route's 405.
        assert.equal((await fetch(`${origin}/api/v1/admin/review-requests`, { headers: { ...browserHeaders, Cookie: northCookie } })).status, 403);
        assert.equal((await fetch(`${origin}/api/v1/admin/review-requests`, { method: 'PUT', headers: { ...browserHeaders, Cookie: northCookie }, body: JSON.stringify({ revision: 0, enabled: false, branches: [] }) })).status, 403);
        assert.equal((await fetch(`${origin}/api/v1/admin/review-requests`, { headers: browserHeaders })).status, 401);
        const reviewSettings = await db.collection<Document & { _id: string }>('growth_settings').findOne({ _id: 'review-requests' });
        const reviewPut = await fetch(`${origin}/api/v1/admin/review-requests`, { method: 'PUT', headers: { ...browserHeaders, Cookie: adminCookie }, body: JSON.stringify({ revision: reviewSettings?.revision ?? 0, enabled: false, branches: [] }) });
        assert.equal(reviewPut.status, 200); assert.equal((await reviewPut.json()).data.enabled, false);
        assert.equal((await fetch(`${origin}/api/v1/admin/review-requests`, { headers: { ...browserHeaders, Cookie: adminCookie } })).status, 200);
        const own = await fetch(`${origin}/api/v1/admin/orders/${order.id}/receipt`, { headers: { ...browserHeaders, Cookie: northCookie } });
        const versioned = await fetch(`${origin}/api/v1/admin/orders/${order.id}/receipt`, { headers: { ...browserHeaders, Cookie: northCookie, 'x-invoice-version': '2' } });
        // An older web sends no version and must not be given fields its strict schema refuses.
        assert.equal((await versioned.json() as { data: { lines: Document[] } }).data.lines.every(line => 'unitPriceMinor' in line), true);
        assert.equal((await own.clone().json() as { data: { lines: Document[] } }).data.lines.some(line => 'unitPriceMinor' in line), false);
        assert.equal(own.status, 200); assert.equal((await own.json()).data.issuer.trn, '100000000000001');
        assert.equal((await fetch(`${origin}/api/v1/admin/orders/${order.id}/receipt`, { headers: { ...browserHeaders, Cookie: southCookie } })).status, 404);
        assert.equal((await fetch(`${origin}/api/v1/admin/orders/${order.id}/receipt`, { headers: browserHeaders })).status, 401);
        assert.equal((await fetch(`${origin}/api/v1/receipts/${order.id}.${'A'.repeat(43)}`, { headers: browserHeaders })).status, 404);
      });
      await db.collection('users').deleteOne({ _id: new ObjectId(admin.id) });
    });

    await t.test('both real HTTP stacks reject forged money, return authoritative prices, and preserve legacy historical reads', async () => {
      const productId = await product(10);
      const app = createApp({ database: { mode: 'enabled', checkReadiness: async () => true }, getDb: async () => db,
        logger: createLogger({ service: 'api', environment: 'development', write: () => undefined }), webOrigin: browserHeaders.Origin, development: true });
      await serve(app, async origin => {
        for (const [field, value] of [['totalAmount', 1], ['deliveryFee', 0], ['price', 1]]) {
          const response = await fetch(`${origin}/api/v1/checkout`, { method: 'POST', headers: browserHeaders, body: JSON.stringify({ ...intent(productId), [String(field)]: value }) });
          assert.equal(response.status, 400);
        }
        const response = await fetch(`${origin}/api/v1/checkout`, { method: 'POST', headers: browserHeaders, body: JSON.stringify(intent(productId)) });
        assert.equal(response.status, 201); const data = (await response.json()).data;
        assert.equal(data.totals.totalMinor, 1000); assert.equal('customer' in data, false);
        assert.equal((await fetch(`${origin}/api/v1/admin/orders/${data.id}/status`, { method: 'POST', headers: browserHeaders, body: '{"status":"cancelled"}' })).status, 401);
        await db.collection('users').insertOne({ _id: new ObjectId(admin.id), username: admin.username, name: admin.name,
          role: 'admin', cities: [], password: await hash('synthetic-password', 4) });
        const login = await fetch(`${origin}/api/v1/auth/login`, { method: 'POST', headers: browserHeaders, body: '{"username":"synthetic","password":"synthetic-password"}' });
        assert.equal(login.status, 200);
        const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
        const result = await fetch(`${origin}/api/v1/admin/orders/${data.id}/status`, { method: 'POST', headers: { ...browserHeaders, Cookie: cookie }, body: '{"status":"cancelled","cancelReason":"other"}' });
        assert.equal(result.status, 200);
      });
      const { createLegacyApp } = require('../backend/app.js');
      const legacy = createLegacyApp({ getCommerceDb: () => db, origins: [browserHeaders.Origin], development: true, auth: { authenticate: async () => admin } });
      await serve(legacy, async origin => {
        const productUrl = `${origin}/api/products/${productId}`;
        const before = (await db.collection('products').findOne({ _id: new ObjectId(productId) }))!;
        await commerce.checkout(intent(productId));
        const stale = await fetch(productUrl, { method: 'PUT', headers: browserHeaders,
          body: JSON.stringify({ stock: 99, expectedStock: before.stock, name: 'Stale' }) });
        assert.equal(stale.status, 409);
        assert.equal((await stale.json()).code, 'STOCK_CHANGED');
        assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.name, before.name);
        const live = (await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock;
        const zero = await fetch(productUrl, { method: 'PUT', headers: browserHeaders, body: JSON.stringify({ stock: 0, expectedStock: live, price: 0, sale: false, salePrice: 0, stockReason: 'Physical count verified', inventoryKey: randomUUID() }) });
        assert.equal(zero.status, 200);
        assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 0);
        const invalid = await fetch(productUrl, { method: 'PUT', headers: browserHeaders, body: '{"price":"10.001"}' });
        assert.equal(invalid.status, 400);
        const noVersion = await fetch(productUrl, { method: 'PUT', headers: browserHeaders, body: '{"stock":4}' });
        assert.equal(noVersion.status, 400);
        await db.collection('products').updateOne({ _id: new ObjectId(productId) }, { $set: { stock: 10, price: before.price, sale: before.sale, salePrice: before.salePrice } });
        const input = intent(productId);
        const created = await fetch(`${origin}/api/orders`, { method: 'POST', headers: browserHeaders, body: JSON.stringify(input) });
        assert.equal(created.status, 201); const result = await created.json();
        assert.equal(result.totals.totalMinor, 1000);
        const replay = await fetch(`${origin}/api/orders`, { method: 'POST', headers: browserHeaders, body: JSON.stringify(input) });
        assert.equal(replay.status, 200);
        const forged = await fetch(`${origin}/api/orders`, { method: 'POST', headers: browserHeaders,
          body: JSON.stringify({ customer: { ...customer, totalAmount: 1, deliveryFee: 0 }, cartItems: [{ _id: productId, quantity: 1, price: 1 }] }) });
        assert.equal(forged.status, 400);
        const mutable = await fetch(`${origin}/api/orders/edit/${result.id}`, { method: 'PUT', headers: browserHeaders, body: '{"customer":{"totalAmount":1}}' });
        assert.equal(mutable.status, 400);
        const read = await fetch(`${origin}/api/orders/${result.id}`, { headers: browserHeaders });
        assert.equal(read.status, 200); const body = await read.json();
        assert.equal(body.cartItems[0]._id.name, 'Original fixture'); assert.equal(body.snapshotAvailable, true);
        for (const query of ['limit=0', 'limit=101', 'offset=-1', 'filter=%7B%22%24where%22%3A%22x%22%7D', 'status=invalid']) assert.equal((await fetch(`${origin}/api/orders?${query}`, { headers: browserHeaders })).status, 400);
        const page = await fetch(`${origin}/api/orders?limit=1&offset=0&status=pending`, { headers: browserHeaders });
        assert.equal(page.status, 200); const listed = await page.json(); assert.equal(listed.length, 1); assert.equal(listed[0].status, 'pending');
        const cancelled = await fetch(`${origin}/api/orders/cancel/${result.id}`, { method: 'PUT', headers: browserHeaders, body: '{"cancelled":true,"cancelReason":"other"}' });
        assert.equal(cancelled.status, 200);
      });

    });

    await t.test('every lifecycle transition follows the approved state machine and failed transitions are immutable', async () => {
      const allowed: Record<string, readonly string[]> = {
        pending: ['confirmed', 'cancelled'], confirmed: ['packed', 'cancelled'], packed: ['dispatched', 'cancelled'],
        dispatched: ['refunded'], cancelled: [], refunded: [],
      };
      for (const from of Object.keys(allowed)) for (const to of Object.keys(allowed)) {
        const productId = await product(2);
        const created = await commerce.checkout(intent(productId));
        const _id = new ObjectId(created.id);
        await db.collection('orders').updateOne({ _id }, { $set: { status: from,
          dispatched: ['dispatched', 'refunded'].includes(from), canceled: from === 'cancelled' } });
        const before = await db.collection('orders').findOne({ _id });
        const command = { status: to, ...(to === 'cancelled' ? { cancelReason: 'other' } : {}), ...(to === 'dispatched' ? { billno: '12345', billamount: 10 } : {}) };
        if (from === to || allowed[from]!.includes(to)) {
          assert.equal((await commerce.transition(created.id, command, admin)).status, to, `${from} -> ${to}`);
          if (from === to) assert.deepEqual(await db.collection('orders').findOne({ _id }), before);
        } else {
          await assert.rejects(commerce.transition(created.id, command, admin), { code: 'INVALID_TRANSITION' }, `${from} -> ${to}`);
          assert.deepEqual(await db.collection('orders').findOne({ _id }), before);
          assert.equal((await db.collection('products').findOne({ _id: new ObjectId(productId) }))!.stock, 1);
        }
      }
    });

    await t.test('supplying less than ordered keeps the original order, never restocks missing units and bills what is sent', async () => {
      const productId = await product(5), second = await product(5);
      const stockOf = async (id: string) => (await db.collection('products').findOne({ _id: new ObjectId(id) }))!.stock;
      const input = { ...intent(productId, 2), items: [{ productId, quantity: 2 }, { productId: second, quantity: 1 }] };
      const created = (await commerce.checkout(input))!, _id = new ObjectId(created.id);
      const original = (await db.collection('orders').findOne({ _id }))!;
      const change = (quantity: number, revision = 0, extra: Document = {}) => ({ revision, items: [{ productId, quantity }], reason: 'Only one on the shelf', customerAgreed: true, ...extra });

      for (const body of [change(3), change(2), change(1, 0, { customerAgreed: false }), change(1, 0, { totalMinor: 1 }),
        { ...change(0), items: [{ productId, quantity: 0 }, { productId: second, quantity: 0 }] },
        { ...change(1), items: [{ productId: String(new ObjectId()), quantity: 0 }] }]) await assert.rejects(commerce.adjust(created.id, body, admin), { code: 'INVALID_REQUEST' });
      const elsewhere = { ...admin, id: String(new ObjectId()), role: 'user' as const, accountType: 'branch' as const, branchId: randomUUID() };
      await assert.rejects(commerce.adjust(created.id, { ...change(1), handledBy: 'Test Person' }, elsewhere), { code: 'NOT_FOUND' });
      assert.deepEqual(await db.collection('orders').findOne({ _id }), original);

      const saved = await commerce.adjust(created.id, change(1), admin);
      assert.deepEqual(saved, { revision: 1, totalMinor: 2000, refundMinor: 1000 });
      // A double submission answers the same way; a different change from a stale screen is refused.
      assert.deepEqual(await commerce.adjust(created.id, change(1), admin), saved);
      await assert.rejects(commerce.adjust(created.id, change(0), admin), { code: 'IDEMPOTENCY_CONFLICT' });
      const adjusted = (await db.collection('orders').findOne({ _id }))!;
      assert.deepEqual([adjusted.lines, adjusted.totals, adjusted.customer], [original.lines, original.totals, original.customer]);
      assert.equal(await stockOf(productId), 3);
      const job = (await db.collection('order_outbox').findOne({ orderId: _id, type: 'adjustment' }))!;
      assert.deepEqual([job.state, job.pushState, job.inAppState, job.staffEmailState], ['pending', 'done', 'done', 'skipped']);

      await commerce.transition(created.id, { status: 'confirmed' }, admin); await commerce.transition(created.id, { status: 'packed' }, admin);
      await assert.rejects(commerce.transition(created.id, { status: 'dispatched', billno: '24680', billamount: 30 }, admin), { code: 'INVALID_REQUEST' });
      await commerce.transition(created.id, { status: 'dispatched', billno: '24680', billamount: 20 }, admin);
      assert.equal(await db.collection('order_outbox').countDocuments({ orderId: _id, type: 'dispatch' }), 1);
      const issuers = await db.collection<Document & { _id: string }>('growth_settings').findOne({ _id: 'tax-issuers' });
      await saveTaxIssuers(db, { revision: issuers?.revision ?? 0, defaultIssuer: { legalName: 'Synthetic Default Pharmacy LLC', address: 'Unit 3, Synthetic Street, Ras Al Khaimah', trn: '100000000000003' }, branches: [] }, admin.id);
      const receipt = await vatReceipt(db, { _id });
      assert.equal(receipt.totalMinor, 2000);
      // Supplying less recomputes the lines: the invoice's unit price and discount must still reconcile.
      assert.ok(receipt.lines.every(line => line.unitPriceMinor !== undefined && line.discountMinor !== undefined && line.unitPriceMinor * line.quantity - line.discountMinor === (receipt.vatMode === 'inclusive' ? line.grossMinor : line.netMinor)));
      await assert.rejects(commerce.adjust(created.id, change(0, 1), admin), { code: 'INVALID_TRANSITION' });

      const cancelled = (await commerce.checkout(intent(await product(5), 2)))!;
      const only = String((await db.collection('orders').findOne({ _id: new ObjectId(cancelled.id) }))!.lines[0].productId);
      await commerce.adjust(cancelled.id, { revision: 0, items: [{ productId: only, quantity: 1 }], reason: 'Damaged pack', customerAgreed: true }, admin);
      await commerce.transition(cancelled.id, { status: 'cancelled', cancelReason: 'other' }, admin);
      // Two were taken at checkout; only the one actually held comes back.
      assert.equal(await stockOf(only), 4);
    });

    await t.test('notification failure retries durable jobs independently of order persistence', async () => {
      const { startOrderOutbox } = require('../backend/commerce/outbox.cjs');
      let calls = 0;
      const worker = startOrderOutbox(async () => db, { send: async () => { calls++; throw new Error('Synthetic outage'); }, onFailure: () => undefined });
      try { await worker.tick(); }
      finally { worker.stop(); }
      assert.equal(calls, 1);
      const job = await db.collection('order_outbox').findOne({ nextAttemptAt: { $exists: true } });
      assert.equal(job!.state, 'pending'); assert.equal(job!.attempts, 1);
      assert.ok(await db.collection('orders').findOne({ _id: job!.orderId }));
    });
    await t.test('the cancellation notice is sent for a cash order that was cancelled before its confirmation went out, after it', async () => {
      const { startOrderOutbox } = require('../backend/commerce/outbox.cjs');
      // Only the random fixture database is touched; earlier tests leave unrelated jobs behind.
      await db.collection('order_outbox').deleteMany({});
      const order = (await commerce.checkout(intent(await product(5), 1)))!;
      await commerce.transition(order.id, { status: 'cancelled', cancelReason: 'unreachable' }, admin);
      const sent: string[] = [];
      const worker = startOrderOutbox(async () => db, { send: async (_order: Document, _signal: unknown, job: Document) => { sent.push(String(job.type ?? 'confirmation')); }, onFailure: () => undefined });
      try { await worker.tick(); await worker.tick(); }
      finally { worker.stop(); }
      assert.deepEqual(sent, ['confirmation', 'cancellation']);
      const jobs = await db.collection('order_outbox').find({ orderId: new ObjectId(order.id) }).toArray();
      assert.deepEqual(jobs.map(job => `${job.type ?? 'confirmation'}:${job.state}`).sort(), ['cancellation:sent', 'confirmation:sent']);
    });
  } finally {
    // Only the random fixture database created by this test is removed.
    assert.match(dbName, /^almina_commerce_test_[a-f0-9]{32}$/);
    await db.dropDatabase(); await client.close();
  }
});
