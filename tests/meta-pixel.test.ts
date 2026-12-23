import assert from 'node:assert/strict';
import test from 'node:test';
import { metaAddressAllowed, metaEvents, ordinaryCategory } from '../apps/web/src/lib/analytics/meta';
import { productSignal, sanitizeCapture, withoutPermission } from '../apps/web/src/lib/analytics/policy';

const origin = 'https://shop.example.invalid';
const general = { _id: 'a'.repeat(24), product_id: 'PD0009', name: 'Vitamin C Booster Shot', productType: 'general', category: { name: 'Skincare' } };
const medicine = { ...general, product_id: 'PD0010', name: 'A prescription medicine', productType: 'prescription' };
const clean = (event: string, properties: Record<string, unknown>) => sanitizeCapture({ event, properties }, origin)!.properties;

const viewed = (product: typeof general, path = '/products/vitamin-c-booster-shot--PD0009') => metaEvents('product_viewed', clean('product_viewed', { ...productSignal(product, 12.5)!, $pathname: path }), path);

test('a general product page counts a page view and the product, by catalogue id and never by name', () => {
  const events = viewed(general);
  assert.deepEqual(events.map(event => event.name), ['PageView', 'ViewContent']);
  assert.deepEqual(events[1]!.params.content_ids, ['PD0009']);
  assert.doesNotMatch(JSON.stringify(events), /Vitamin C|Skincare/);
});

test('medicines, health categories and products named for a condition are never reported', () => {
  const cart = clean('product_added_to_cart', { ...productSignal(medicine, 30)!, quantity: 1 });
  assert.deepEqual(metaEvents('product_added_to_cart', cart, '/'), []);
  assert.deepEqual(viewed(medicine, '/products/a-prescription-medicine'), []);
  for (const category of ['Condoms', 'Sexual Wellness', 'First Aid', 'Wheel Chair and Walkers', 'Feminine Care', 'Vitamins & Supplements', 'Health Monitors', 'A new category', '']) assert.deepEqual(viewed({ ...general, category: { name: category } }), [], category);
  for (const name of ['Minoxidil 5% For Men', 'Anti Hairloss Shampoo', 'Moov Headlice Shampoo', 'Acne Foam Cleanser', 'Cream For Eczema And Atopic Skin', 'Intimate Wash Menopause', 'Prenatal DHA', 'Regaine Hair Foam', 'Anti-Colic Bottle', 'Zinc 30 Tablets']) assert.deepEqual(viewed({ ...general, name }), [], name);
  assert.deepEqual(viewed(general, '/products/old-name-for-acne--PD0009'), [], 'an address naming a condition is withheld whatever the product is called now');
  for (const name of ['Mascara Black', 'Coconut Deodorant', 'Kids Shampoo', 'Sensitive Skin Lotion']) assert.equal(viewed({ ...general, name }).length, 2, name);
  for (const name of ['Skincare', 'Hair Care', 'Baby Care', 'Diaper', 'Proteins', 'Oral Care', 'Lip Care', 'Mens Care']) assert.equal(ordinaryCategory(name), true, name);
});

test('Meta may see only addresses that say nothing about health', () => {
  const page = '/products/vitamin-c-booster-shot--PD0009', ad = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=arencia&utm_content=a&fbclid=x&brid=y&waaem=z';
  assert.equal(metaAddressAllowed(page, ad, page), true, 'the advert address of the reported product');
  assert.equal(metaAddressAllowed(page, ad), false); assert.equal(metaAddressAllowed('/products/other', '', page), false);
  for (const path of ['/', '/cart', '/offers', '/checkout', '/categories/skincare', `/categories/hair-care--${'a'.repeat(24)}`, '/collections/baby-care']) assert.equal(metaAddressAllowed(path), true, path);
  assert.equal(metaAddressAllowed('/checkout', '?guest=1'), true); assert.equal(metaAddressAllowed('/checkout/stripe', '?result=returned'), true);
  for (const path of ['/search', '/account', '/account/orders', '/unsubscribe', '/brands/durex', '/guides/condoms', '/categories/condoms', '/categories/hair-loss-thinning', '/categories/medicines', '/categories/acne', '/ar/products/x', '/wholesale', '/admin']) assert.equal(metaAddressAllowed(path), false, path);
  for (const query of ['?q=aspirin', '?brand=Durex', '?utm_term=aspirin', '?token=x']) assert.equal(metaAddressAllowed('/', query), false, query);
  assert.deepEqual(metaEvents('$pageview', {}, page), [], 'a page view alone does not know its product');
  assert.deepEqual(metaEvents('$pageview', {}, '/').map(event => event.name), ['PageView']);
});

test('add to cart carries quantity and value; searches are withheld', () => {
  const props = clean('product_added_to_cart', { ...productSignal(general, 10)!, quantity: 3 });
  assert.equal(metaEvents('product_added_to_cart', props, '/categories/skincare')[0]!.params.value, 30);
  assert.deepEqual(metaEvents('search_performed', { search_term: 'aspirin' }, '/'), []);
});

test('purchase uses the order total and a random event id; test payments are skipped', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  assert.deepEqual(metaEvents('checkout_confirmed', clean('checkout_confirmed', { value_aed: 99.5, purchase_id: id }), '/checkout/stripe'), [{ name: 'Purchase', params: { currency: 'AED', value: 99.5 }, eventId: id }]);
  assert.deepEqual(metaEvents('checkout_confirmed', clean('checkout_confirmed', { value_aed: 99.5, test_payment: true }), '/checkout'), []);
  assert.deepEqual(metaEvents('customer_signed_in', {}, '/'), []);
});

test('anonymous counts never carry the catalogue id', () => {
  const stripped = withoutPermission({ event: 'product_viewed', properties: { ...productSignal(medicine, 1)!, catalog_id: 'PD0010' } })!;
  assert.equal(stripped.properties.catalog_id, undefined);
});
