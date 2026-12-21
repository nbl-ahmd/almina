import assert from 'node:assert/strict';
import test from 'node:test';
import { metaEvent, metaPageAllowed } from '../apps/web/src/lib/analytics/meta';
import { productSignal, sanitizeCapture, withoutPermission } from '../apps/web/src/lib/analytics/policy';

const origin = 'https://shop.example.invalid';
const general = { _id: 'a'.repeat(24), product_id: 'PD0009', name: 'Vitamin C', productType: 'general', category: { name: 'Vitamins' } };
const medicine = { ...general, product_id: 'PD0010', name: 'A prescription medicine', productType: 'prescription' };
const clean = (event: string, properties: Record<string, unknown>) => sanitizeCapture({ event, properties }, origin)!.properties;

test('a general product is reported by catalogue id only, never by name', () => {
  const event = metaEvent('product_viewed', clean('product_viewed', { ...productSignal(general, 12.5)!, $pathname: '/products/vitamin-c' }), '/products/vitamin-c')!;
  assert.equal(event.name, 'ViewContent');
  assert.deepEqual(event.params.content_ids, ['PD0009']);
  assert.doesNotMatch(JSON.stringify(event), /Vitamin C|Vitamins/);
});

test('a medicine is never reported to Meta', () => {
  const props = clean('product_added_to_cart', { ...productSignal(medicine, 30)!, quantity: 1 });
  assert.equal(metaEvent('product_added_to_cart', props, '/categories/medicines'), null);
  assert.equal(metaEvent('product_viewed', props, '/products/a-prescription-medicine'), null);
});

test('add to cart carries quantity and value; searches and product-page views are withheld', () => {
  const props = clean('product_added_to_cart', { ...productSignal(general, 10)!, quantity: 3 });
  assert.equal(metaEvent('product_added_to_cart', props, '/categories/vitamins')!.params.value, 30);
  assert.equal(metaEvent('product_added_to_cart', props, '/search'), null);
  assert.equal(metaEvent('$pageview', {}, '/products/anything'), null);
  assert.equal(metaEvent('$pageview', {}, '/search'), null);
  assert.equal(metaEvent('$pageview', {}, '/ar/products/anything'), null);
  assert.equal(metaEvent('$pageview', {}, '/categories/vitamins')!.name, 'PageView');
  assert.equal(metaPageAllowed('/account/orders'), false);
});

test('purchase uses the order total and a random event id; test payments are skipped', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  const sale = metaEvent('checkout_confirmed', clean('checkout_confirmed', { value_aed: 99.5, purchase_id: id }), '/checkout/stripe')!;
  assert.deepEqual(sale, { name: 'Purchase', params: { currency: 'AED', value: 99.5 }, eventId: id });
  assert.equal(metaEvent('checkout_confirmed', clean('checkout_confirmed', { value_aed: 99.5, test_payment: true }), '/checkout'), null);
  assert.equal(metaEvent('customer_signed_in', {}, '/'), null);
});

test('anonymous counts never carry the catalogue id', () => {
  const stripped = withoutPermission({ event: 'product_viewed', properties: { ...productSignal(medicine, 1)!, catalog_id: 'PD0010' } })!;
  assert.equal(stripped.properties.catalog_id, undefined);
});
