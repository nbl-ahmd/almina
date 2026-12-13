import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { MongoClient, ObjectId, type Document } from 'mongodb';
import { createLogger } from '@almina/config/logger';
import { checkoutDtoSchema, growthMetricsResponseSchema, orderSourcesSchema } from '@almina/contracts';
import { createCommerceService, quoteHash } from '../apps/api/src/modules/orders/commerce';
import { createStripePayments, prepareStripeStorage, type StripeTransport } from '../apps/api/src/modules/payments/stripe';
import { legacyOrderDto } from '../apps/api/src/modules/orders/legacy-dto';
import { orderDetailDto, orderDetailProjection } from '../apps/api/src/modules/orders/dto';
import { orderSources } from '../apps/api/src/modules/growth/order-sources';
import { growthMetrics } from '../apps/api/src/modules/growth/metrics';
import { createApp } from '../apps/api/src/app';
import { migrateCommerce } from '../scripts/migrations/commerce';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');
const source = { source: 'instagram', medium: 'social', campaign: 'winter-care', referrerDomain: 'instagram.com' };
/** Everything a browser could send that must never be stored, and must never fail the order. */
const hostile: unknown[] = [
  'instagram', 42, true, null, [], [source], {},
  { source: 'someone@example.invalid' }, { source: '0501234567' }, { campaign: 'x'.repeat(101) }, { source: { $ne: null } },
  { utm_term: 'private search words', term: 'private search words', url: 'https://example.invalid/?q=private' },
  { referrerDomain: 'https://example.invalid/private/path' }, { referrerDomain: '192.168.1.20' }, { referrerDomain: 'person@example.invalid' },
];

test('optional order attribution on a disposable replica set', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('attribution_' + randomUUID().replaceAll('-', ''));
  const commerce = createCommerceService(async () => db), category = new ObjectId(), product = new ObjectId();
  const customer = { name: 'Synthetic', mobile: '0501234567', email: 'synthetic@example.invalid', emirate: 'Ras al-Khaimah', city: 'City', address: 'Synthetic address', payment: 'cash' };
  const items = [{ productId: String(product), quantity: 1 }];
  const intent = (extra: Record<string, unknown> = {}) => ({ customer, items, idempotencyKey: randomUUID(), ...extra });
  const stock = async () => (await db.collection('products').findOne({ _id: product }))!.stock as number;
  const stored = async (id: string) => (await db.collection('orders').findOne({ _id: new ObjectId(id) }))!;
  const receipt = async (key: string) => db.collection('checkout_requests').findOne({ _id: createHash('sha256').update(key).digest('hex') as never });
  try {
    await db.collection('categories').insertOne({ _id: category, name: 'Care' });
    await db.collection('products').insertOne({ _id: product, product_id: 'PD_ATTR', name: 'Synthetic care', category, price: 20, stock: 500, vat: true });
    await db.collection('stores').insertOne({ status: 'open' });
    await migrateCommerce(db);

    await t.test('a checkout stores the validated source without changing price, stock, fingerprint or response', async () => {
      const quote = await commerce.quote({ customer, items }), before = await stock();
      const plain = intent({ acceptedQuoteHash: quoteHash(quote) });
      const tagged = intent({ acceptedQuoteHash: quoteHash(quote), marketingAttribution: { ...source, source: 'Instagram', utm_term: 'dropped' } });
      const first = await commerce.checkout(plain), second = await commerce.checkout(tagged);
      assert.deepEqual(second.totals, first.totals);
      assert.equal(await stock(), before - 2);
      assert.deepEqual(Object.keys(second).sort(), Object.keys(first).sort());
      checkoutDtoSchema.parse(second);
      assert.deepEqual((await stored(second.id)).marketingAttribution, source);
      assert.equal(Object.hasOwn(await stored(first.id), 'marketingAttribution'), false);
      assert.equal((await receipt(tagged.idempotencyKey))!.fingerprint, (await receipt(plain.idempotencyKey))!.fingerprint);
    });

    await t.test('an idempotent replay never conflicts, and the first submission wins', async () => {
      const tagged = intent({ marketingAttribution: source }), order = await commerce.checkout(tagged), before = await stock();
      for (const marketingAttribution of [source, { source: 'other', campaign: 'later' }, 'invalid', undefined]) {
        const replay = await commerce.checkout({ ...tagged, marketingAttribution });
        assert.equal(replay.replayed, true);
        assert.equal(replay.id, order.id);
      }
      assert.deepEqual((await stored(order.id)).marketingAttribution, source);
      const plain = intent(), unattributed = await commerce.checkout(plain);
      assert.equal((await commerce.checkout({ ...plain, marketingAttribution: source })).id, unattributed.id);
      assert.equal(Object.hasOwn(await stored(unattributed.id), 'marketingAttribution'), false);
      assert.equal(await stock(), before - 1);
      await assert.rejects(commerce.checkout({ ...tagged, items: [{ productId: String(product), quantity: 2 }] }), { code: 'IDEMPOTENCY_CONFLICT' });
    });

    await t.test('concurrent retries create one attributed order', async () => {
      const input = intent({ marketingAttribution: source }), before = await stock(), count = await db.collection('orders').countDocuments();
      const results = await Promise.all(Array.from({ length: 5 }, () => commerce.checkout(input)));
      assert.equal(new Set(results.map(result => result.id)).size, 1);
      assert.equal(await stock(), before - 1);
      assert.equal(await db.collection('orders').countDocuments(), count + 1);
    });

    await t.test('invalid attribution is dropped and the order still succeeds', async () => {
      for (const marketingAttribution of hostile) {
        const order = await commerce.checkout(intent({ marketingAttribution }));
        assert.equal(order.replayed, false);
        assert.equal(Object.hasOwn(await stored(order.id), 'marketingAttribution'), false, JSON.stringify(marketingAttribution));
      }
      const mixed = await commerce.checkout(intent({ marketingAttribution: { source: 'google', medium: 'someone@example.invalid', utm_term: 'x' } }));
      assert.deepEqual((await stored(mixed.id)).marketingAttribution, { source: 'google' });
      // Attribution cannot rescue or widen an otherwise refused request.
      await assert.rejects(commerce.checkout(intent({ marketingAttribution: source, totalMinor: 1 })), { code: 'INVALID_REQUEST' });
      const count = await db.collection('orders').countDocuments();
      await assert.rejects(commerce.checkout({ ...intent({ marketingAttribution: source }), items: [{ productId: String(product), quantity: 1000 }] }), { code: 'INSUFFICIENT_STOCK' });
      assert.equal(await db.collection('orders').countDocuments(), count);
    });

    await t.test('card checkout stores the source and its retry is unaffected by it', async () => {
      await prepareStripeStorage(db, true);
      const sessions = new Map<string, Document>();
      const transport: StripeTransport = {
        async create(params) {
          const id = 'cs_test_' + randomUUID().replaceAll('-', '');
          sessions.set(id, { id, livemode: false, mode: 'payment', client_reference_id: params.client_reference_id, currency: 'aed', amount_total: params.line_items![0]!.price_data!.unit_amount,
            status: 'open', payment_status: 'unpaid', url: 'https://checkout.stripe.com/c/pay/' + id, expires_at: params.expires_at, payment_intent: null });
          return sessions.get(id);
        },
        async retrieve(id) { return sessions.get(id); },
        async expire(id) { return sessions.get(id); },
        verify: () => { throw new Error('Not used'); },
      };
      const payments = createStripePayments(async () => db, { origin: 'http://localhost:3000', transport });
      const card = { ...customer, payment: 'stripe' };
      const body = { customer: card, items, idempotencyKey: randomUUID(), acceptedQuoteHash: quoteHash(await commerce.quote({ customer: card, items })), marketingAttribution: source };
      const started = await payments.start(body);
      const order = (await db.collection('orders').findOne({ orderId: started.orderId }))!;
      assert.deepEqual(order.marketingAttribution, source);
      assert.equal((await payments.start({ ...body, marketingAttribution: { source: 'changed' } })).orderId, started.orderId);
      assert.equal((await payments.start({ ...body, marketingAttribution: 'invalid' })).orderId, started.orderId);
      assert.deepEqual((await db.collection('orders').findOne({ orderId: started.orderId }))!.marketingAttribution, source);
      assert.equal(sessions.size, 1);
    });

    await t.test('orders placed before attribution still read, and staff order views do not carry it', async () => {
      const old = { _id: new ObjectId(), orderId: 'OD_OLD', dispatched: true, canceled: false, createdAt: new Date(), customer: { name: 'Old', totalAmount: 12.5 }, cartItems: [] };
      await db.collection('orders').insertOne(old);
      assert.equal(orderDetailDto(old).status, 'dispatched');
      assert.equal(legacyOrderDto(old).status, 'dispatched');
      const tagged = await commerce.checkout(intent({ marketingAttribution: source })), document = await stored(tagged.id);
      assert.equal(Object.hasOwn(legacyOrderDto(document), 'marketingAttribution'), false);
      assert.equal(JSON.stringify(orderDetailDto(document)).includes('winter-care'), false);
      assert.equal(Object.keys(orderDetailProjection).some(key => key.startsWith('marketingAttribution')), false);
      const actor = { id: String(new ObjectId()), role: 'admin' } as never;
      await commerce.transition(tagged.id, { status: 'cancelled', cancelReason: 'other' }, actor);
      assert.deepEqual((await stored(tagged.id)).marketingAttribution, source);
    });

    await t.test('the report groups retail sales by source and leaves out what was not sold', async () => {
      const report = db.collection('orders'), start = new Date('2026-01-01T00:00:00Z'), end = new Date('2026-02-01T00:00:00Z');
      let sequence = 0;
      const row = (minor: number, extra: Document = {}) => ({ schemaVersion: 2, orderId: `REPORT${sequence++}`, status: 'pending', createdAt: new Date('2026-01-10T00:00:00Z'), totals: { totalMinor: minor }, ...extra });
      const google = { source: 'google', medium: 'cpc', campaign: 'brand' };
      const card = (state: string, testMode = false) => ({ provider: 'stripe', testMode, state, attemptId: randomUUID() });
      await report.insertMany([
        row(1000, { marketingAttribution: google }),
        row(2000, { marketingAttribution: { ...google, referrerDomain: 'google.com' }, status: 'dispatched' }),
        row(4000, { marketingAttribution: google, status: 'cancelled' }),
        row(8000, { marketingAttribution: google, status: 'refunded' }),
        row(300, { marketingAttribution: google, payment: card('refunded'), status: 'dispatched' }),
        row(90000, { marketingAttribution: google, payment: card('awaiting_payment') }),
        row(90000, { marketingAttribution: google, payment: card('expired'), status: 'cancelled' }),
        row(90000, { marketingAttribution: google, payment: card('paid', true) }),
        row(90000, { marketingAttribution: google, channel: 'wholesale' }),
        row(90000, { marketingAttribution: google, createdAt: new Date('2025-12-31T00:00:00Z') }),
        row(500, { marketingAttribution: { referrerDomain: 'bing.com' }, payment: card('paid') }),
        row(700),
        row(50, { marketingAttribution: { source: 'someone@example.invalid' } }),
        row(25, { marketingAttribution: 'corrupt' }),
      ]);
      const result = orderSourcesSchema.parse(await orderSources(db, start, end));
      assert.deepEqual(result.rows, [
        { source: 'google', medium: 'cpc', campaign: 'brand', referral: false, orders: 2, revenueMinor: 3000, dispatchedOrders: 1, dispatchedRevenueMinor: 2000, cancelledOrders: 3 },
        { source: 'bing.com', medium: null, campaign: null, referral: true, orders: 1, revenueMinor: 500, dispatchedOrders: 0, dispatchedRevenueMinor: 0, cancelledOrders: 0 },
      ]);
      assert.deepEqual(result.unrecorded, { orders: 3, revenueMinor: 775, dispatchedOrders: 0, dispatchedRevenueMinor: 0, cancelledOrders: 0 });
      assert.equal(result.other.sources, 0);

      await report.insertMany(Array.from({ length: 60 }, (_, index) => row(1, { marketingAttribution: { source: `source-${index}` } })));
      const capped = orderSourcesSchema.parse(await orderSources(db, start, end));
      assert.equal(capped.rows.length, 50);
      assert.deepEqual([capped.other.sources, capped.other.orders, capped.other.revenueMinor], [12, 12, 12]);
      const metrics = growthMetricsResponseSchema.parse(await growthMetrics(db, { days: 30 }, end));
      assert.equal(metrics.orderSources!.rows.length, 50);
    });

    await t.test('the API accepts any attribution value, and only administrators read the report', async () => {
      const app = createApp({ database: { mode: 'enabled', checkReadiness: async () => true }, getDb: async () => db, development: true, webOrigin: 'http://localhost:3000', rateLimit: 1000,
        logger: createLogger({ service: 'api', environment: 'development', level: 'error', write: () => {} }) });
      const server = createServer(app); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
      const headers = { 'Content-Type': 'application/json', origin: 'http://localhost:3000', 'X-CSRF-Protection': '1' };
      try {
        for (const marketingAttribution of [source, ...hostile]) {
          const response = await fetch(base + '/checkout', { method: 'POST', headers, body: JSON.stringify(intent({ marketingAttribution })) });
          assert.equal(response.status, 201, JSON.stringify(marketingAttribution));
          const body = JSON.stringify(await response.json());
          assert.equal(body.includes('winter-care') || body.includes('marketingAttribution'), false);
        }
        const path = base + '/admin/growth/metrics?days=30', userId = new ObjectId(), token = 'a'.repeat(43), password = 'synthetic-password';
        assert.equal((await fetch(path)).status, 401);
        await db.collection('users').insertOne({ _id: userId, username: 'report-staff', name: 'Synthetic staff', role: 'user', cities: [], password });
        const hash = (value: string) => createHash('sha256').update(value).digest('hex');
        await db.collection('api_sessions').insertOne({ userId, tokenHash: hash(token), scheme: 'cookie-v2', passwordFingerprint: hash(password), expiresAt: new Date(Date.now() + 100000) });
        const cookie = { cookie: 'almina_session=' + token };
        assert.equal((await fetch(path, { headers: cookie })).status, 403);
        await db.collection('users').updateOne({ _id: userId }, { $set: { role: 'admin' } });
        const allowed = await fetch(path, { headers: cookie });
        assert.equal(allowed.status, 200);
        const data = growthMetricsResponseSchema.parse((await allowed.json() as { data: unknown }).data);
        assert.ok(data.orderSources!.rows.some(row => row.campaign === 'winter-care'));
        assert.equal(JSON.stringify(data.orderSources).includes(customer.email), false);
      } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
    });
  } finally { await db.dropDatabase(); await client.close(); }
});
