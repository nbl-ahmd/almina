import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObjectId } from 'mongodb';
import { catalogueItemSchema, decimalToMinor, grossFromNetMinor, minorToDecimal, vatBreakdown, type VatPolicy } from '@almina/contracts';
import { calculateQuote, moneyMinor } from '../apps/api/src/modules/orders/commerce';
import { catalogueItem } from '../apps/api/src/modules/catalog/admin-catalogue';
import { catalogCreationInput } from '../apps/api/src/modules/catalog/creation';
import { approvedPolicy } from '../scripts/migrations/commerce';
import { projectAdminResponse } from '../apps/web/src/lib/admin/policy';

const inclusive: VatPolicy = { vatMode: 'inclusive', vatRateBps: 500 };
const exclusive: VatPolicy = { vatMode: 'exclusive', vatRateBps: 500 };
const id = 'a'.repeat(24);
const product = { _id: new ObjectId(id), product_id: 'PD0001', name: 'Synthetic', stock: 5, vat: true };
const checkoutVat = (extra: Record<string, unknown>, policy = approvedPolicy) =>
  calculateQuote({ items: [{ productId: id, quantity: 1 }], customer: { emirate: policy.delivery[0]!.emirate } }, [{ ...product, ...extra }], { ...policy, minimumOrderMinor: 0 }).lines[0]!.taxMinor;

test('the staff VAT figure for one unit equals what checkout records, for regular and offer prices in both VAT modes', () => {
  for (const policy of [approvedPolicy, { ...approvedPolicy, vatMode: 'exclusive' as const }]) {
    for (let minor = 0; minor <= 3000; minor++) {
      const price = minor / 100;
      assert.equal(vatBreakdown(minor, policy)!.vatMinor, checkoutVat({ price }, policy), `${policy.vatMode} ${price}`);
      assert.equal(vatBreakdown(minor, policy)!.vatMinor, checkoutVat({ price: 100, sale: true, salePrice: price }, policy), `${policy.vatMode} offer ${price}`);
    }
    for (const price of [99.75, 145.95, 189, 1234.56, 99999.99]) assert.equal(vatBreakdown(decimalToMinor(price)!, policy)!.vatMinor, checkoutVat({ price }, policy));
  }
});

test('inclusive VAT is part of the price and exclusive VAT is added to it', () => {
  assert.deepEqual(vatBreakdown(9975, inclusive), { netMinor: 9500, vatMinor: 475, grossMinor: 9975 });
  assert.deepEqual(vatBreakdown(9500, exclusive), { netMinor: 9500, vatMinor: 475, grossMinor: 9975 });
  assert.deepEqual(vatBreakdown(1000, { ...inclusive, vatRateBps: 0 }), { netMinor: 1000, vatMinor: 0, grossMinor: 1000 });
});

test('a typed price before VAT survives the trip to a VAT-inclusive price and back, at any rate', () => {
  for (const rate of [500, 750, 1500]) for (let net = 0; net <= 50000; net++) {
    const gross = grossFromNetMinor(net, rate)!;
    assert.equal(vatBreakdown(gross, { vatMode: 'inclusive', vatRateBps: rate })!.netMinor, net, `${rate} ${net}`);
  }
  // The catalogue import's rule: source price plus VAT rounded once to fils.
  assert.equal(grossFromNetMinor(1001, 500), 1001 + Math.floor((1001 * 5 + 50) / 100));
});

test('some saved prices cannot be rebuilt from their parts, which is why the editor never rewrites a saved price', () => {
  const { netMinor } = vatBreakdown(10, inclusive)!;
  assert.equal(netMinor, 10);
  assert.equal(grossFromNetMinor(netMinor, 500), 11);
});

test('fils conversion matches checkout and refuses fractions of a fils, signs and huge values', () => {
  for (const value of ['0', '7', '12.5', '12.05', 99.75, '000123.40']) assert.equal(decimalToMinor(value), moneyMinor(value));
  for (const value of ['', '.5', '1.', '-1', '1.001', 'abc', null, undefined, Number.NaN, 1e21, '99999999999999999']) assert.equal(decimalToMinor(value), null, String(value));
  assert.equal(minorToDecimal(5), '0.05');
  assert.equal(minorToDecimal(9975), '99.75');
  assert.equal(vatBreakdown(-1, inclusive), null);
  assert.equal(vatBreakdown(1.5, inclusive), null);
});

test('list rows describe VAT on the price charged now, and only a saved true applies it', () => {
  const row = (extra: Record<string, unknown>, policy: VatPolicy | null = inclusive) => catalogueItem({ ...product, price: 105, ...extra }, policy).vat;
  assert.deepEqual(row({}), { applies: true, amountMinor: 500, included: true });
  assert.deepEqual(row({ sale: true, salePrice: 21 }), { applies: true, amountMinor: 100, included: true });
  assert.deepEqual(row({ sale: false, salePrice: 21 }), { applies: true, amountMinor: 500, included: true });
  assert.deepEqual(row({}, exclusive), { applies: true, amountMinor: 525, included: false });
  // Older documents may have no flag; checkout charges no VAT for them.
  for (const vat of [false, undefined, 'TRUE', 1]) assert.deepEqual(row({ vat }), { applies: false, amountMinor: 0, included: true });
  // No amount is invented for a missing policy, an unreadable price or an offer above the price.
  for (const [extra, policy] of [[{}, null], [{ price: 1.001 }, inclusive], [{ price: null }, inclusive], [{ sale: true, salePrice: 200 }, inclusive]] as const) {
    assert.equal(row(extra, policy)!.amountMinor, null);
  }
});

test('VAT details reach the website only when asked for, and the website accepts a list without them', () => {
  const plain = catalogueItem({ ...product, price: 105 });
  assert.equal('vat' in plain, false);
  assert.equal(catalogueItemSchema.safeParse(plain).success, true);
  const counts = { views: { all: 1, live: 1, hidden: 0, outofstock: 0, sale: 0 }, filters: Object.fromEntries(['all', 'missing-photo', 'has-photo', 'ready', 'identity', 'classification', 'prescription', 'content',
    'missing-brand', 'missing-gtin', 'missing-pack', 'missing-manufacturer', 'missing-description'].map(key => [key, 0])) };
  for (const item of [plain, catalogueItem({ ...product, price: 105 }, inclusive)]) {
    assert.deepEqual(projectAdminResponse('products/catalogue', { items: [item], total: 1, offset: 0, counts }), { items: [item], total: 1, offset: 0, counts });
  }
});

test('the editor detail response keeps the saved VAT flag', () => {
  assert.deepEqual(projectAdminResponse(`products/${id}`, { _id: id, price: 10, vat: true }), { _id: id, price: 10, vat: true });
});

test('a new product has VAT only when the request says so', () => {
  const input = { name: 'Synthetic', category: id, barcode: '1', price: '10.50', stock: '1', sale: 'false' };
  assert.equal(catalogCreationInput(input).vat, false);
  assert.equal(catalogCreationInput({ ...input, vat: 'true' }).vat, true);
  assert.equal(catalogCreationInput({ ...input, vat: 'false' }).vat, false);
  for (const vat of ['TRUE', 'yes', 1, '5']) assert.throws(() => catalogCreationInput({ ...input, vat }), { code: 'INVALID_REQUEST' });
});
