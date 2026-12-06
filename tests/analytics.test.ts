import assert from 'node:assert/strict';
import test from 'node:test';
import { analyticsMode, contactChannel, productSignal, searchTerm, withoutPermission, safePath, safeUrl, sanitizeCapture, contactContext } from '../apps/web/src/lib/analytics/policy';
import { ga4Event, ga4Page } from '../apps/web/src/lib/analytics/ga4';
import { purchaseDetails } from '../apps/web/src/lib/analytics/purchase';
import { readWebEnvironment } from '@almina/config/env';

const origin = 'https://shop.example.invalid';
const capture = (event: string, properties: Record<string, unknown>) => sanitizeCapture({ event, properties, $set: { email: 'a@b.invalid' }, $set_once: { x: 1 } }, origin);

test('analytics needs permission unless anonymous counting is switched on, and privacy signals stop everything', () => {
  assert.equal(analyticsMode('allowed', false, false), 'full');
  assert.equal(analyticsMode('unset', false, false), 'off');
  assert.equal(analyticsMode('declined', false, false), 'off');
  assert.equal(analyticsMode('unset', false, true), 'anonymous');
  assert.equal(analyticsMode('declined', false, true), 'anonymous');
  for (const choice of ['allowed', 'declined', 'unset'] as const) assert.equal(analyticsMode(choice, true, true), 'off');
});

test('addresses become page types, so slugs, order references and tokens never leave', () => {
  assert.equal(safePath('/products/insulin-pen--PD0042'), '/products/:product');
  assert.equal(safePath('/categories/diabetes--aaaaaaaaaaaaaaaaaaaaaaaa'), '/categories/:category');
  assert.equal(safePath('/health-guides/managing-asthma'), '/health-guides/:guide');
  assert.equal(safePath('/account/orders/OD1234'), '/account/orders/:order');
  assert.equal(safePath('/ar/categories/pain-relief'), '/ar/:section/:page');
  assert.equal(safePath('/productdetails/PD0042'), '/other');
  assert.equal(safePath('/admin/orders'), null);
  assert.equal(safePath('/wholesale'), null);
  for (const path of ['/', '/search', '/checkout/stripe', '/products/:product', '/account/orders/:order', '/other']) assert.equal(safePath(path), path);
});

test('only safe campaign tags survive a query string', () => {
  assert.equal(safeUrl(`${origin}/search?q=metformin&utm_source=google&utm_medium=cpc&utm_term=metformin&gclid=abc&token=secret#x`),
    `${origin}/search?utm_source=google&utm_medium=cpc`);
  assert.equal(safeUrl(`${origin}/?utm_source=someone%40example.invalid&utm_campaign=0501234567`), `${origin}/`);
  assert.equal(safeUrl('javascript:alert(1)'), undefined);
});

test('the sanitizer denies unknown events and properties and never writes person data', () => {
  for (const event of ['$identify', '$set', '$autocapture', '$snapshot', '$opt_in', 'anything']) assert.equal(capture(event, {}), null);
  assert.equal(capture('$pageview', { $current_url: `${origin}/admin/orders` }), null);
  assert.equal(capture('$pageleave', { $pathname: '/wholesale/catalogue' }), null);
  const result = capture('$pageview', {
    token: 'phc_x', distinct_id: 'anonymous', $current_url: `${origin}/products/insulin--PD1?q=insulin`, $pathname: '/products/insulin--PD1',
    $referrer: 'https://www.google.com/search?q=insulin', $referring_domain: 'www.google.com', title: 'Insulin pen', $title: 'Insulin pen',
    $session_entry_url: `${origin}/search?q=insulin`, $session_entry_pathname: '/products/insulin--PD1', $initial_current_url: `${origin}/search?q=insulin`,
    $prev_pageview_pathname: '/health-guides/asthma', $el_text: 'Insulin', $elements: [{ text: 'Insulin' }], $set: { name: 'Person' },
    email: 'a@b.invalid', utm_term: 'insulin', utm_source: 'newsletter', locale: 'en', product_name: { nested: 'Insulin' },
  });
  assert(result);
  assert.deepEqual(result.properties, {
    token: 'phc_x', distinct_id: 'anonymous', $current_url: `${origin}/products/:product`, $pathname: '/products/:product',
    $referrer: 'https://www.google.com/', $referring_domain: 'www.google.com', $session_entry_url: `${origin}/search`,
    $session_entry_pathname: '/products/:product', $prev_pageview_pathname: '/health-guides/:guide', utm_source: 'newsletter', locale: 'en',
  });
  assert.equal(JSON.stringify(result).toLowerCase().includes('insulin'), false);
  assert.equal('$set' in result, false);
  assert.equal('$set_once' in result, false);
});

test('shop event values are validated', () => {
  assert.deepEqual(capture('checkout_failed', { error_code: 'INSUFFICIENT_STOCK' })?.properties, { error_code: 'INSUFFICIENT_STOCK' });
  assert.deepEqual(capture('checkout_failed', { error_code: 'Phone 0501234567 rejected', value_aed: -1, channel: '+971500000000' })?.properties, {});
});

test('only confirmed general-sale and OTC products are named', () => {
  const product = { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'Daily care', brand: 'Care', category: { name: 'Skincare' } };
  assert.deepEqual(productSignal({ ...product, productType: 'general' }, 12), { product_id: product._id, product_name: 'Daily care', product_category: 'Skincare', product_brand: 'Care', price_aed: 12 });
  assert.equal(productSignal({ ...product, productType: 'otc' }, 12)?.product_otc, true);
  for (const productType of ['prescription', 'unreviewed', '', undefined]) assert.equal(productSignal({ ...product, productType }, 12), undefined);
});

test('products are named except in intimate categories or with a sensitive name', () => {
  const named = (category: string, name = 'Daily item') => productSignal({ _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name, productType: 'general', category: { name: category } }, 12) !== undefined;
  for (const category of ['Skincare', 'Self Medications', 'kids & Infant Medications', 'Medical Supplies']) assert.equal(named(category), true, category);
  for (const category of ['Condoms', 'Sexual Wellness', 'Feminine Care', 'Diaper', 'General']) assert.equal(named(category), false, category);
  for (const name of ['Woltest Pregnancy Test Cassette', '21st Diabetic Formula', 'Accu Fine Needle 31G', 'Novamed BP Monitor', 'Omron Complete BPM ECG',
    'Wellman Conception Tablets', 'Stud 100 Desensitizing Delay Spray', 'Urine Container 60 ml', 'Stool Container', 'Glucose Test Strips']) assert.equal(named('Medical Supplies', name), false, name);
  for (const name of ['Face Mask 3 Ply', 'Gluco Chondroitin 60', 'Braun Thermometer', 'Perfume Tester']) assert.equal(named('Medical Supplies', name), true, name);
});

test('search words pass unless they could identify someone or name a sensitive matter', () => {
  assert.equal(searchTerm('  Panadol   Extra '), 'panadol extra');
  assert.deepEqual(capture('search_performed', { search_term: 'Sunscreen SPF 50' })?.properties, { search_term: 'sunscreen spf 50' });
  for (const term of ['a@b.com', '050 123 4567', '٠٥٠١٢٣٤٥٦٧', '784-1990-1234567-1', 'pregnancy test', 'insulin pen', 'جهاز سكري', 'x'.repeat(81), ''])
    assert.equal(searchTerm(term), undefined, term);
});

test('anonymous counting carries no search words or medicine details', () => {
  assert.deepEqual(withoutPermission({ event: 'product_viewed', properties: { search_term: 'panadol', product_otc: true, product_id: 'x', product_name: 'Panadol', price_aed: 5, quantity: 1 } })?.properties, { quantity: 1 });
  assert.deepEqual(withoutPermission({ event: 'product_viewed', properties: { product_name: 'Lotion' } })?.properties, { product_name: 'Lotion' });
});

test('checkout starts and opened search results pass without unlisted properties', () => {
  assert.deepEqual(capture('checkout_started', { item_count: 2 })?.properties, { item_count: 2 });
  assert.deepEqual(capture('search_result_clicked', { position: 3, query: 'metformin' })?.properties, { position: 3 });
});

test('funnel events keep only validated values', () => {
  assert.deepEqual(capture('cart_viewed', { item_count: 2, value_aed: 30, email: 'a@b.c' })?.properties, { item_count: 2, value_aed: 30 });
  assert.deepEqual(capture('customer_signed_in', { sign_in_method: 'google' })?.properties, { sign_in_method: 'google' });
  assert.deepEqual(capture('customer_signed_in', { sign_in_method: 'a@b.c' })?.properties, {});
  assert.deepEqual(capture('checkout_reviewed', { payment_method: 'stripe' })?.properties, { payment_method: 'stripe' });
  assert.notEqual(capture('product_removed_from_cart', { quantity: 1 }), null);
});

test('purchases carry value and size only; contact links carry the channel only', () => {
  assert.deepEqual(purchaseDetails({ totalMinor: 4550, lines: [{ quantity: 2 }, { quantity: 1 }] }, 'cash'), { value_aed: 45.5, item_count: 3, payment_method: 'cash' });
  assert.equal(contactChannel('https://wa.me/971500000000?text=Insulin'), 'whatsapp');
  assert.equal(contactChannel('tel:+971500000000'), 'phone');
  assert.equal(contactChannel('/products/x'), undefined);
});

test('analytics settings default to off and a mistyped value cannot stop the shop', () => {
  const off = readWebEnvironment({});
  assert.equal(off.POSTHOG_PROJECT_KEY, undefined);
  assert.equal(off.POSTHOG_HOST, 'https://eu.i.posthog.com');
  assert.equal(off.POSTHOG_COOKIELESS_ENABLED, false);
  const on = readWebEnvironment({ POSTHOG_PROJECT_KEY: `phc_${'a'.repeat(40)}`, POSTHOG_HOST: 'https://e.shop.example.invalid', POSTHOG_COOKIELESS_ENABLED: 'true' });
  assert.equal(on.POSTHOG_PROJECT_KEY, `phc_${'a'.repeat(40)}`);
  assert.equal(on.POSTHOG_HOST, 'https://e.shop.example.invalid');
  assert.equal(on.POSTHOG_COOKIELESS_ENABLED, true);
  const wrong = readWebEnvironment({ POSTHOG_PROJECT_KEY: 'phx_personal_secret', POSTHOG_HOST: 'http://insecure.example.invalid', POSTHOG_COOKIELESS_ENABLED: 'yes' });
  assert.equal(wrong.POSTHOG_PROJECT_KEY, undefined);
  assert.equal(wrong.POSTHOG_HOST, 'https://eu.i.posthog.com');
  assert.equal(wrong.POSTHOG_COOKIELESS_ENABLED, false);
});

test('Google receives shopping events under its own names and nothing diagnostic', () => {
  const product = { product_id: 'bbbbbbbbbbbbbbbbbbbbbbbb', product_name: 'Daily care', product_category: 'Skincare', price_aed: 12, quantity: 2 };
  assert.deepEqual(ga4Event('product_added_to_cart', product), { name: 'add_to_cart', params: { currency: 'AED', value: 24,
    items: [{ item_id: product.product_id, item_name: 'Daily care', item_category: 'Skincare', price: 12, quantity: 2 }] } });
  assert.deepEqual(ga4Event('product_viewed', { quantity: 1 }), { name: 'view_item', params: {} });
  assert.deepEqual(ga4Event('checkout_confirmed', { value_aed: 40, payment_method: 'cash', item_count: 2 }), { name: 'purchase', params: { currency: 'AED', value: 40, payment_type: 'cash' } });
  assert.equal(ga4Event('checkout_confirmed', { value_aed: 40, test_payment: true }), null);
  assert.deepEqual(ga4Event('search_performed', {}), { name: 'site_search', params: {} });
  assert.deepEqual(ga4Event('search_performed', { search_term: 'panadol' }), { name: 'search', params: { search_term: 'panadol' } });
  assert.deepEqual(ga4Event('campaign_clicked', { campaign: 'winter' }), { name: 'select_promotion', params: { promotion_id: 'winter' } });
  assert.deepEqual(ga4Event('checkout_failed', { error_code: 'INSUFFICIENT_STOCK' }), { name: 'checkout_failed', params: { error_code: 'INSUFFICIENT_STOCK' } });
  assert.deepEqual(ga4Event('cart_viewed', { value_aed: 30, item_count: 2 }), { name: 'view_cart', params: { currency: 'AED', value: 30, item_count: 2 } });
  assert.deepEqual(ga4Event('checkout_reviewed', { payment_method: 'stripe' }), { name: 'add_payment_info', params: { payment_type: 'stripe' } });
  assert.deepEqual(ga4Event('customer_signed_in', { sign_in_method: 'google' }), { name: 'login', params: { method: 'google' } });
  assert.equal(ga4Event('product_removed_from_cart', { quantity: 1 })?.name, 'remove_from_cart');
  assert.equal(ga4Event('product_saved', {})?.name, 'add_to_wishlist');
  for (const event of ['$web_vitals', '$pageleave', 'client_error', 'cart_updated']) assert.equal(ga4Event(event, {}), null);
});

test('Google never reads the real address, title or referrer path', () => {
  assert.deepEqual(ga4Page({ $current_url: `${origin}/products/insulin--PD1?q=insulin&utm_source=mail`, $pathname: '/products/:product' }, 'https://www.google.com/search?q=insulin', origin),
    { page_location: `${origin}/products/:product?utm_source=mail`, page_title: '/products/:product', page_referrer: 'https://www.google.com/' });
});

test('the Google measurement ID is optional and a mistyped one only switches it off', () => {
  assert.equal(readWebEnvironment({}).GA4_MEASUREMENT_ID, undefined);
  assert.equal(readWebEnvironment({ GA4_MEASUREMENT_ID: 'G-ABC1234567' }).GA4_MEASUREMENT_ID, 'G-ABC1234567');
  assert.equal(readWebEnvironment({ GA4_MEASUREMENT_ID: 'UA-1234' }).GA4_MEASUREMENT_ID, undefined);
});

test('a dead link is counted by its section and cleaned words only, and a chat click carries where it sat', () => {
  const view = capture('not_found_viewed', { missing_section: 'brands', missing_term: 'viagra', assisted: true, locale: 'en', $current_url: `${origin}/brands/viagra?utm_term=x`, $pathname: '/brands/viagra', message: 'hello', phone: '971500000000' });
  assert.deepEqual(view?.properties, { missing_section: 'brands', missing_term: 'viagra', assisted: true, locale: 'en', $current_url: `${origin}/brands/:brand`, $pathname: '/brands/:brand' });
  assert.equal(capture('not_found_viewed', { missing_term: 'a@b.invalid', missing_section: 'https://evil.invalid' })?.properties.missing_term, undefined);
  assert.equal(capture('not_found_viewed', { missing_term: 'x'.repeat(61) })?.properties.missing_term, undefined);
  assert.equal(capture('not_found_viewed', { missing_term: 'فيجرا 50' })?.properties.missing_term, 'فيجرا 50');
  const attributes: Record<string, string> = { 'data-contact-source': 'not_found', 'data-missing-section': 'brands', 'data-missing-term': 'viagra', 'data-assisted': 'true' };
  assert.deepEqual(contactContext(name => attributes[name] ?? null), { contact_source: 'not_found', missing_term: 'viagra', missing_section: 'brands', assisted: true });
  assert.deepEqual(contactContext(() => null), {});
  assert.equal(contactContext(name => name === 'data-contact-source' ? 'search_empty' : name === 'data-missing-term' ? 'x'.repeat(61) : null).missing_term, undefined);
});
