import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createLogger } from '@almina/config/logger';
import { createApp } from '../apps/api/src/app';
import { MongoClient, ObjectId } from 'mongodb';
import { listCoupons, listPublicCoupons, saveCoupon, deleteCoupon } from '../apps/api/src/modules/coupons/service';
import { createCommerceService, quoteHash } from '../apps/api/src/modules/orders/commerce';
import { approvedPolicy } from '../scripts/migrations/commerce';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1');
test('campaign coupon pricing, configuration and transactional usage', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect();
  const db = client.db('coupons_' + randomUUID().replaceAll('-', ''));
  const category = new ObjectId(), care = new ObjectId(), medicine = new ObjectId(), actor = String(new ObjectId());
  const definition = {
    code: 'Care-10', enabled: true, discount: { type: 'percent', basisPoints: 1000, capMinor: 375 },
    minimumMinor: 4000, maximumUses: 1, startsAt: null, endsAt: null, revision: 0,
  };
  const customer = { name: 'Synthetic', mobile: '0501234567', email: 'synthetic@example.invalid',
    emirate: 'Ras al-Khaimah', city: 'City', address: 'Synthetic address', payment: 'cash' };
  const items = [{ productId: String(care), quantity: 1 }, { productId: String(medicine), quantity: 1 }];
  const input = { items, customer, couponCode: 'care-10' };
  const shopper = String(new ObjectId()), second = String(new ObjectId());
  try {
    await db.collection('categories').insertOne({ _id: category, name: 'Care' });
    const product = { category, price: 60, stock: 8, vat: true, contentReviewed: true };
    await db.collection('products').insertMany([
      { ...product, _id: care, name: 'Reviewed care', product_id: 'PD01', sale: true, salePrice: 50, productType: 'general' },
      { ...product, _id: medicine, name: 'OTC medicine', product_id: 'PD02', productType: 'otc' },
    ]);
    await db.collection('stores').insertOne({ status: 'open' });
    await db.collection('commerce_policies').insertOne({ _id: 'checkout' as never, ...approvedPolicy });
    await db.collection('commerce_counters').insertOne({ _id: 'orders' as never, ready: true, value: 5000 });

    const first = await saveCoupon(db, definition, actor);
    assert.equal(first.code, 'CARE-10');
    await assert.rejects(saveCoupon(db, definition, actor), { code: 'IDEMPOTENCY_CONFLICT' });
    const domain = createCommerceService(async () => db);
    // Every coupon call below is made by a signed-in customer unless it says otherwise.
    const service = {
      previewCoupon: (raw: unknown, id = shopper) => domain.previewCoupon(raw, id),
      quote: (raw: unknown, id = shopper) => domain.quote(raw, id),
      checkout: (raw: unknown, id = shopper) => domain.checkout(raw, id),
      transition: domain.transition,
    };
    await assert.rejects(service.previewCoupon({ couponCode: first.code, items: items.slice(1) }), { code: 'COUPON_UNAVAILABLE' });
    await assert.rejects(service.quote({ ...input, voucherCode: 'AM-'+'A'.repeat(24) }), { code: 'COUPON_COMBINATION' });
    const preview = await service.previewCoupon({ couponCode: 'care-10', items });
    // Guests are refused by the domain itself, whether or not the code exists.
    for (const couponCode of ['CARE-10', 'NO-SUCH']) {
      await assert.rejects(domain.previewCoupon({ couponCode, items }), { code: 'COUPON_SIGN_IN_REQUIRED', status: 401 });
      await assert.rejects(domain.quote({ items, customer, couponCode }), { code: 'COUPON_SIGN_IN_REQUIRED' });
      await assert.rejects(domain.checkout({ items, customer, couponCode, idempotencyKey: randomUUID(), acceptedQuoteHash: 'a'.repeat(64) }), { code: 'COUPON_SIGN_IN_REQUIRED' });
    }
    assert.equal((await domain.quote({ items, customer })).coupon, undefined);
    assert.deepEqual(preview, { code: 'CARE-10', discountMinor: 375 });
    const quote = await service.quote(input);
    assert.deepEqual(quote.coupon, preview);
    assert.equal(quote.subtotalMinor, 11000);
    assert.equal(quote.lines.find(line => line.productId === String(care))!.couponDiscountMinor, 375);
    assert.equal(quote.lines.find(line => line.productId === String(medicine))!.couponDiscountMinor, 0);
    assert.equal(quote.lines.find(line => line.productId === String(care))!.taxMinor, 220);
    assert.equal(quote.totalMinor, (await service.quote({ items, customer })).totalMinor - 375);
    await assert.rejects(service.checkout({ ...input, idempotencyKey: randomUUID() }), { code: 'INVALID_REQUEST' });
    await assert.rejects(service.checkout({ ...input, idempotencyKey: randomUUID(), acceptedQuoteHash: 'a'.repeat(64) }), { code: 'PRICE_CHANGED' });
    assert.equal((await listCoupons(db)).items[0]!.uses, 0);

    const intents = Array.from({ length: 2 }, () => ({ ...input, idempotencyKey: randomUUID(), acceptedQuoteHash: quoteHash(quote) }));
    const attempts = await Promise.allSettled(intents.map(intent => service.checkout(intent)));
    const winner = attempts.findIndex(row => row.status === 'fulfilled');
    const success = attempts[winner]!;
    assert.ok(success.status === 'fulfilled');
    assert.equal(attempts.filter(row => row.status === 'fulfilled').length, 1);
    assert.equal((await service.checkout(intents[winner]!)).id, success.value.id);
    assert.equal((await listCoupons(db)).items[0]!.uses, 1);
    assert.equal(await db.collection('orders').countDocuments(), 1);
    assert.equal((await db.collection('products').findOne({ _id: care }))!.stock, 7);
    await service.transition(success.value.id, { status: 'cancelled', cancelReason: 'other' }, { id: actor, role: 'admin' } as never);
    await service.transition(success.value.id, { status: 'cancelled', cancelReason: 'other' }, { id: actor, role: 'admin' } as never);
    assert.equal((await listCoupons(db)).items[0]!.uses, 0);
    assert.deepEqual((await db.collection('orders').findOne({ _id: new ObjectId(success.value.id) }))!.totals.coupon, preview);

    const update = { ...definition, revision: first.revision, discount: { type: 'fixed', amountMinor: 6000 }, minimumMinor: 6000 };
    const saved = await saveCoupon(db, update, actor);
    await assert.rejects(service.quote(input), { code: 'COUPON_MINIMUM' });
    await assert.rejects(saveCoupon(db, update, actor), { code: 'IDEMPOTENCY_CONFLICT' });
    const expired = await saveCoupon(db, { ...update, revision: saved.revision, endsAt: '2000-01-01T00:00:00Z' }, actor);
    await assert.rejects(service.quote(input), { code: 'COUPON_UNAVAILABLE' });
    await saveCoupon(db, { ...update, revision: expired.revision, minimumMinor: 0 }, actor);
    assert.equal((await service.quote(input)).coupon?.discountMinor, 5000);

    // Scopes. A second reviewed product in another category lets a scope pick one line out of a mixed basket.
    const otherCategory = new ObjectId(), lotion = new ObjectId();
    await db.collection('categories').insertOne({ _id: otherCategory, name: 'Body' });
    await db.collection('products').insertOne({ ...product, _id: lotion, category: otherCategory, name: 'Reviewed lotion', product_id: 'PD03', productType: 'general', price: 40 });
    const mixed = [{ productId: String(care), quantity: 1 }, { productId: String(lotion), quantity: 1 }];
    const categoryCoupon = { code: 'BODY-20', enabled: true, discount: { type: 'percent', basisPoints: 2000, capMinor: null }, minimumMinor: 3000,
      maximumUses: null, startsAt: null, endsAt: null, revision: 0, title: '20% off body care', description: 'Body care only.',
      scope: { type: 'categories', categoryIds: [String(otherCategory)] }, listed: true };
    const savedScope = await saveCoupon(db, categoryCoupon, actor);
    assert.deepEqual(savedScope.scope, { ...categoryCoupon.scope, mainCategoryIds: [], subcategoryIds: [], allPlaces: false });
    // Only the lotion line (AED 40) is discounted: 20% = 800 fils, and the care line gets nothing.
    const scoped = await service.quote({ items: mixed, customer, couponCode: 'BODY-20' });
    assert.equal(scoped.coupon?.discountMinor, 800);
    assert.equal(scoped.lines.find(line => line.productId === String(lotion))!.couponDiscountMinor, 800);
    assert.equal(scoped.lines.find(line => line.productId === String(care))!.couponDiscountMinor, 0);
    // The minimum is measured on the eligible subtotal: AED 40 meets AED 30, but a basket without body care does not apply at all.
    await assert.rejects(service.previewCoupon({ couponCode: 'BODY-20', items: [{ productId: String(care), quantity: 2 }] }), { code: 'COUPON_NOT_APPLICABLE' });
    await saveCoupon(db, { ...categoryCoupon, revision: savedScope.revision, minimumMinor: 5000 }, actor);
    await assert.rejects(service.previewCoupon({ couponCode: 'BODY-20', items: mixed }), { code: 'COUPON_MINIMUM' });

    const productCoupon = { ...categoryCoupon, code: 'CARE-ONLY', minimumMinor: 0, discount: { type: 'fixed', amountMinor: 700 }, scope: { type: 'products', productIds: [String(care)] }, listed: false };
    await saveCoupon(db, productCoupon, actor);
    const productQuote = await service.quote({ items: mixed, customer, couponCode: 'CARE-ONLY' });
    assert.equal(productQuote.lines.find(line => line.productId === String(care))!.couponDiscountMinor, 700);
    assert.equal(productQuote.lines.find(line => line.productId === String(lotion))!.couponDiscountMinor, 0);

    // A row saved before scopes existed (no title, description, scope or listed) still reads and applies to everything eligible.
    await db.collection('checkout_coupons').insertOne({ _id: 'LEGACY-5' as never, enabled: true, discount: { type: 'fixed', amountMinor: 500 }, minimumMinor: 0,
      maximumUses: null, startsAt: null, endsAt: null, revision: 1, uses: 0, updatedBy: actor, updatedAt: new Date() });
    assert.ok((await listCoupons(db)).items.some(item => item.code === 'LEGACY-5' && item.scope.type === 'all' && item.listed === false));
    assert.equal((await service.previewCoupon({ couponCode: 'LEGACY-5', items: mixed })).discountMinor, 500);

    // Only listed, live codes are public, and their product/category ids are not exposed.
    const offers = await listPublicCoupons(db);
    assert.deepEqual(offers.items.map(item => item.code), ['BODY-20']);
    assert.equal(offers.items[0]!.scope, 'categories');
    assert.ok(!JSON.stringify(offers).includes(String(otherCategory)));

    // Offer items and exclusions. The care product is on offer (60 down to 50); the lotion is not.
    const rules = { code: 'NO-OFFERS', revision: 0, enabled: true, discount: { type: 'percent', basisPoints: 1000, capMinor: null },
      minimumMinor: 0, maximumUses: null, startsAt: null, endsAt: null, excludeSaleItems: true, perCustomerLimit: 1 };
    const noOffers = await saveCoupon(db, rules, actor);
    const mixedQuote = await service.quote({ items: mixed, customer, couponCode: 'NO-OFFERS' });
    assert.deepEqual(mixedQuote.lines.map(line => line.couponDiscountMinor), [0, 400]);
    await assert.rejects(service.previewCoupon({ couponCode: 'NO-OFFERS', items: [{ productId: String(care), quantity: 1 }] }), { code: 'COUPON_NOT_APPLICABLE' });
    // A main category exclusion is resolved from the section's current parent, including extra places.
    const mainCategory = new ObjectId();
    await db.collection('categories').updateOne({ _id: otherCategory }, { $set: { mainCategory } });
    await db.collection('products').updateOne({ _id: care }, { $set: { placements: [{ category: otherCategory }] } });
    const excluding = await saveCoupon(db, { ...rules, code: 'NOT-BODY', excludeSaleItems: false, perCustomerLimit: null, exclude: { mainCategoryIds: [String(mainCategory)] } }, actor);
    assert.deepEqual(excluding.exclude.mainCategoryIds, [String(mainCategory)]);
    await assert.rejects(service.previewCoupon({ couponCode: 'NOT-BODY', items: mixed }), { code: 'COUPON_NOT_APPLICABLE' });
    await db.collection('products').updateOne({ _id: care }, { $unset: { placements: '' } });
    assert.equal((await service.previewCoupon({ couponCode: 'NOT-BODY', items: mixed })).discountMinor, 500);

    // One use per customer holds under concurrent orders and retries, and cancellation gives it back once.
    const limited = { items: mixed, customer, couponCode: 'NO-OFFERS' };
    const accepted = quoteHash(mixedQuote);
    const place = () => ({ ...limited, idempotencyKey: randomUUID(), acceptedQuoteHash: accepted });
    const racing = [place(), place(), place()];
    const raced = await Promise.allSettled(racing.map(intent => service.checkout(intent)));
    const placed = raced.flatMap((row, index) => row.status === 'fulfilled' ? [{ order: row.value, intent: racing[index]! }] : []);
    assert.equal(placed.length, 1);
    assert.ok(raced.every(row => row.status === 'fulfilled' || (row.reason as { code?: string }).code === 'COUPON_ALREADY_USED'));
    assert.equal((await service.checkout(placed[0]!.intent)).replayed, true);
    // A signed-out retry still replays; another account cannot take the order over.
    assert.equal((await domain.checkout(placed[0]!.intent)).replayed, true);
    await assert.rejects(service.checkout(placed[0]!.intent, second), { code: 'IDEMPOTENCY_CONFLICT' });
    await assert.rejects(service.previewCoupon({ couponCode: 'NO-OFFERS', items: mixed }), { code: 'COUPON_ALREADY_USED' });
    assert.equal((await service.previewCoupon({ couponCode: 'NO-OFFERS', items: mixed }, second)).discountMinor, 400);
    const uses = async () => ({ total: (await db.collection('checkout_coupons').findOne({ _id: 'NO-OFFERS' as never }))!.uses,
      mine: (await db.collection('coupon_customer_uses').findOne({ _id: ('NO-OFFERS:' + shopper) as never }))!.count });
    assert.deepEqual(await uses(), { total: 1, mine: 1 });
    const order = await db.collection('orders').findOne({ _id: new ObjectId(placed[0]!.order.id) });
    assert.deepEqual([order!.customerId, order!.couponCustomerId], [shopper, shopper]);
    await service.transition(placed[0]!.order.id, { status: 'cancelled', cancelReason: 'other' }, { id: actor, role: 'admin' } as never);
    await service.transition(placed[0]!.order.id, { status: 'cancelled', cancelReason: 'other' }, { id: actor, role: 'admin' } as never);
    assert.deepEqual(await uses(), { total: 0, mine: 0 });
    // Editing the coupon later never changes the placed order.
    await saveCoupon(db, { ...rules, revision: noOffers.revision, discount: { type: 'fixed', amountMinor: 100 } }, actor);
    assert.equal((await db.collection('orders').findOne({ _id: order!._id }))!.totals.coupon.discountMinor, 400);

    // Every change is audited with its before and after, and a rejected edit leaves no entry.
    const history = await db.collection('coupon_audit').find({ code: 'NO-OFFERS' }).sort({ createdAt: 1 }).toArray();
    assert.deepEqual(history.map(row => [row.action, row.actor, row.before?.discount.type ?? null, row.after.discount.type]), [['create', actor, null, 'percent'], ['update', actor, 'percent', 'fixed']]);
    await assert.rejects(saveCoupon(db, { ...rules, revision: noOffers.revision }, actor), { code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal(await db.collection('coupon_audit').countDocuments({ code: 'NO-OFFERS' }), 2);

    // Deleting needs the current revision, hides and stops the code, keeps orders and history, and retires the code.
    await assert.rejects(deleteCoupon(db, { code: 'NO-OFFERS', revision: noOffers.revision }, actor), { code: 'IDEMPOTENCY_CONFLICT' });
    await deleteCoupon(db, { code: 'NO-OFFERS', revision: 2 }, actor);
    await assert.rejects(service.previewCoupon({ couponCode: 'NO-OFFERS', items: mixed }, second), { code: 'COUPON_UNAVAILABLE' });
    assert.ok(!(await listCoupons(db)).items.some(item => item.code === 'NO-OFFERS'));
    for (const revision of [0, 3]) await assert.rejects(saveCoupon(db, { ...rules, revision }, actor), { code: 'IDEMPOTENCY_CONFLICT' });
    await assert.rejects(deleteCoupon(db, { code: 'NO-OFFERS', revision: 3 }, actor), { code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal((await db.collection('orders').findOne({ _id: order!._id }))!.totals.coupon.discountMinor, 400);
    assert.equal((await db.collection('coupon_audit').countDocuments({ code: 'NO-OFFERS', action: 'delete' })), 1);

    // Ten unavailable codes lock further attempts for that account only, through preview, quote and checkout alike.
    const guesser = String(new ObjectId());
    for (let attempt = 0; attempt < 4; attempt++) await assert.rejects(service.previewCoupon({ couponCode: 'GUESS-' + attempt, items: mixed }, guesser), { code: 'COUPON_UNAVAILABLE' });
    for (let attempt = 0; attempt < 3; attempt++) await assert.rejects(service.quote({ items: mixed, customer, couponCode: 'GUESS-Q' }, guesser), { code: 'COUPON_UNAVAILABLE' });
    for (let attempt = 0; attempt < 3; attempt++) await assert.rejects(service.checkout({ items: mixed, customer, couponCode: 'GUESS-C', idempotencyKey: randomUUID(), acceptedQuoteHash: 'a'.repeat(64) }, guesser), { code: 'COUPON_UNAVAILABLE' });
    await assert.rejects(service.previewCoupon({ couponCode: 'NOT-BODY', items: mixed }, guesser), { code: 'RATE_LIMITED' });
    await assert.rejects(service.quote({ items: mixed, customer, couponCode: 'NOT-BODY' }, guesser), { code: 'RATE_LIMITED' });
    assert.equal((await service.previewCoupon({ couponCode: 'NOT-BODY', items: mixed }, second)).discountMinor, 500);

    // The HTTP boundary: the customer comes from the session cookie, never from the request.
    const api = createServer(createApp({ database: { mode: 'enabled', checkReadiness: async () => true }, getDb: async () => db, development: true,
      webOrigin: 'http://localhost:3000', logger: createLogger({ service: 'api', environment: 'development', write: () => undefined }) }));
    await new Promise<void>(resolve => api.listen(0, '127.0.0.1', resolve));
    try {
      const base = 'http://127.0.0.1:' + (api.address() as AddressInfo).port + '/api/v1';
      const token = randomBytes(32).toString('base64url'), account = new ObjectId();
      await db.collection('customers').insertOne({ _id: account, email: customer.email });
      await db.collection('customer_sessions').insertOne({ _id: createHash('sha256').update(token).digest('hex') as never, customerId: account, expiresAt: new Date(Date.now() + 60000) });
      const post = (path: string, body: unknown, cookie = '') => fetch(base + path, { method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', 'X-CSRF-Protection': '1', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
      const preview = { couponCode: 'NOT-BODY', items: mixed }, quoteBody = { items: mixed, customer, couponCode: 'NOT-BODY' };
      for (const cookie of ['', 'almina_customer=' + randomBytes(32).toString('base64url')]) {
        for (const [path, body] of [['/growth/coupon-preview', preview], ['/checkout/quote', quoteBody],
          ['/checkout', { ...quoteBody, idempotencyKey: randomUUID(), acceptedQuoteHash: 'a'.repeat(64) }]] as const) {
          const response = await post(path, body, cookie);
          assert.equal(response.status, 401, path);
          assert.equal((await response.json() as { error: { code: string } }).error.code, 'COUPON_SIGN_IN_REQUIRED', path);
        }
      }
      assert.equal((await post('/admin/growth/coupon-delete', { code: 'NOT-BODY', revision: 1 }, 'almina_customer=' + token)).status, 401);
      const cookie = 'almina_customer=' + token;
      assert.equal((await post('/growth/coupon-preview', preview, cookie)).status, 200);
      const quoted = await post('/checkout/quote', quoteBody, cookie);
      assert.equal(quoted.status, 200);
      const { data } = await quoted.json() as { data: Parameters<typeof quoteHash>[0] };
      assert.equal((await post('/checkout', { ...quoteBody, customerId: shopper, idempotencyKey: randomUUID(), acceptedQuoteHash: quoteHash(data) }, cookie)).status, 400);
      assert.equal((await post('/checkout', { ...quoteBody, idempotencyKey: randomUUID(), acceptedQuoteHash: quoteHash(data) }, cookie)).status, 201);
      assert.equal(await db.collection('orders').countDocuments({ couponCustomerId: String(account) }), 1);
    } finally { api.closeAllConnections(); await new Promise(resolve => api.close(resolve)); }
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
