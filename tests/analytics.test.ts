import assert from 'node:assert/strict';
import test from 'node:test';
import { analyticsAssetsOrigin, analyticsMode, contactChannel, productSignal, searchTerm, withoutPermission, safePath, safeUrl, sanitizeCapture, contactContext } from '../apps/web/src/lib/analytics/policy';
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

test('catalogue addresses keep their name while order, account and unusual addresses stay page types', () => {
  assert.equal(safePath('/products/insulin-pen--PD0042'), '/products/insulin-pen--PD0042');
  assert.equal(safePath('/categories/diabetes--aaaaaaaaaaaaaaaaaaaaaaaa'), '/categories/diabetes--aaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(safePath('/health-guides/managing-asthma'), '/health-guides/managing-asthma');
  assert.equal(safePath('/guides/sunscreen-guide'), '/guides/sunscreen-guide');
  assert.equal(safePath('/guides'), '/guides');
  assert.equal(safePath('/ar/categories/pain-relief'), '/ar/categories/pain-relief');
  assert.equal(safePath('/brands/%D9%81%D9%8A%D8%AC%D8%B1%D8%A7'), '/brands/%D9%81%D9%8A%D8%AC%D8%B1%D8%A7');
  assert.equal(safePath('/products/a b'), '/products/:product');
  assert.equal(safePath('/products/' + 'x'.repeat(201)), '/products/:product');
  assert.equal(safePath('/account/orders/OD1234'), '/account/orders/:order');
  assert.equal(safePath('/ar/account/orders/OD1234'), '/ar/:section/:page');
  assert.equal(safePath('/productdetails/PD0042'), '/other');
  assert.equal(safePath('/unsubscribe/token123'), '/other');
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
  for (const event of ['$identify', '$set', '$autocapture', '$opt_in', 'anything']) assert.equal(capture(event, {}), null);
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
    token: 'phc_x', distinct_id: 'anonymous', $current_url: `${origin}/products/insulin--PD1`, $pathname: '/products/insulin--PD1',
    $referrer: 'https://www.google.com/', $referring_domain: 'www.google.com', $session_entry_url: `${origin}/search`,
    $session_entry_pathname: '/products/insulin--PD1', $prev_pageview_pathname: '/health-guides/asthma', utm_source: 'newsletter', locale: 'en',
  });
  assert.equal(JSON.stringify(result).includes('q=insulin'), false);
  assert.equal('$set' in result, false);
  assert.equal('$set_once' in result, false);
});

test('faults and replay chunks pass as bounded structures, element text and person data do not', () => {
  const fault = capture('$exception', { $exception_list: [{ type: 'TypeError', value: 'x is undefined', stacktrace: { frames: [] } }], $exception_fingerprint: 'abc', $el_text: 'Insulin', email: 'a@b.invalid' });
  assert.deepEqual(Object.keys(fault!.properties).sort(), ['$exception_fingerprint', '$exception_list']);
  const chunk = capture('$snapshot', { $snapshot_data: [{ type: 2 }], $session_id: 's', $window_id: 'w', $snapshot_source: 'web' });
  assert.deepEqual(Object.keys(chunk!.properties).sort(), ['$session_id', '$snapshot_data', '$snapshot_source', '$window_id']);
  assert.equal(capture('$snapshot', { $snapshot_data: [{ text: 'x'.repeat(2_600_000) }] })?.properties.$snapshot_data, undefined);
  assert.equal(capture('$snapshot', { $current_url: `${origin}/admin/orders`, $snapshot_data: [] }), null);
  assert.ok(capture('$rageclick', {}) && capture('$dead_click', {}));
});

test('shop event values are validated', () => {
  assert.deepEqual(capture('checkout_failed', { error_code: 'INSUFFICIENT_STOCK' })?.properties, { error_code: 'INSUFFICIENT_STOCK' });
  assert.deepEqual(capture('checkout_failed', { error_code: 'Phone 0501234567 rejected', value_aed: -1, channel: '+971500000000' })?.properties, {});
});

test('every product is named, and those that are not plain general-sale goods are marked', () => {
  const product = { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'Daily care', brand: 'Care', category: { name: 'Skincare' } };
  assert.deepEqual(productSignal({ ...product, productType: 'general' }, 12), { product_id: product._id, product_name: 'Daily care', product_category: 'Skincare', product_brand: 'Care', price_aed: 12 });
  for (const productType of ['otc', 'prescription', 'unreviewed', '', undefined]) assert.equal(productSignal({ ...product, productType }, 12)?.product_otc, true, String(productType));
  assert.equal(productSignal({ ...product, name: 'Viagra 50 mg', productType: 'prescription', category: { name: 'Sexual Health' } }, 12)?.product_name, 'Viagra 50 mg');
});

test('search words pass unless they could identify someone', () => {
  assert.equal(searchTerm('  Panadol   Extra '), 'panadol extra');
  assert.equal(searchTerm('Viagra 50mg'), 'viagra 50mg');
  assert.deepEqual(capture('search_performed', { search_term: 'Sunscreen SPF 50' })?.properties, { search_term: 'sunscreen spf 50' });
  for (const term of ['a@b.com', '050 123 4567', '٠٥٠١٢٣٤٥٦٧', '784-1990-1234567-1', 'x'.repeat(81), '']) assert.equal(searchTerm(term), undefined, term);
});

test('anonymous counting carries no search words or medicine details', () => {
  assert.deepEqual(withoutPermission({ event: 'product_viewed', properties: { search_term: 'panadol', product_otc: true, product_id: 'x', product_name: 'Panadol', price_aed: 5, quantity: 1 } })?.properties, { quantity: 1 });
  assert.deepEqual(withoutPermission({ event: 'product_viewed', properties: { product_name: 'Lotion' } })?.properties, { product_name: 'Lotion' });
  // A page view does not say whether its product is a medicine, so no product address leaves without permission.
  assert.deepEqual(withoutPermission({ event: '$pageview', properties: { $current_url: 'https://shop.example/products/insulin-pen--PD1?utm_source=news', $pathname: '/ar/products/insulin-pen--PD1', $referrer: 'https://shop.example/products/insulin-pen--PD1', $prev_pageview_pathname: '/products/insulin-pen--PD1', locale: 'en' } })?.properties,
    { $current_url: 'https://shop.example/products/:product?utm_source=news', $pathname: '/ar/products/:product', $referrer: 'https://shop.example/products/:product', $prev_pageview_pathname: '/products/:product', locale: 'en' });
  assert.equal(withoutPermission({ event: '$pageview', properties: { $pathname: '/brands/medico' } })?.properties.$pathname, '/brands/medico', 'other catalogue addresses keep their name');
});

test('checkout starts and opened search results pass without unlisted properties', () => {
  assert.deepEqual(capture('checkout_started', { item_count: 2 })?.properties, { item_count: 2 });
  assert.deepEqual(capture('search_result_clicked', { position: 3, query: 'metformin' })?.properties, { position: 3 });
});

test('funnel events keep only validated values', () => {
  assert.deepEqual(capture('cart_viewed', { item_count: 2, value_aed: 30, email: 'a@b.c' })?.properties, { item_count: 2, value_aed: 30 });
  assert.deepEqual(capture('checkout_quote_shown', { delivery_fee_aed: 0, free_delivery: true, value_aed: 42, item_count: 2, payment_method: 'cod' })?.properties, { delivery_fee_aed: 0, free_delivery: true, value_aed: 42, item_count: 2, payment_method: 'cod' });
  for (const name of ['checkout_signin_required', 'checkout_guest_continued', 'checkout_payment_step', 'review_survey_offered']) assert.equal(capture(name, {})?.event, name);
  assert.deepEqual(capture('checkout_quote_shown', { delivery_fee_aed: 5, address: 'Villa 1, Street 2' })?.properties, { delivery_fee_aed: 5 });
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

test('Google receives shopping, removed-page and diagnostic events under its own names', () => {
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
  assert.deepEqual(ga4Event('$pageview', { locale: 'en', $pathname: '/products/panadol--PD1' }), { name: 'page_view', params: { language: 'en', page_type: 'products' } });
  assert.deepEqual(ga4Event('$pageview', { $pathname: '/' }), { name: 'page_view', params: { page_type: 'home' } });
  assert.deepEqual(ga4Event('not_found_viewed', { missing_section: 'brands', missing_term: 'viagra', assisted: true }), { name: 'page_not_found', params: { section: 'brands', item_name: 'viagra', pharmacist_assisted: true } });
  assert.deepEqual(ga4Event('contact_clicked', { channel: 'whatsapp', contact_source: 'assisted_page', missing_term: 'viagra', assisted: true }),
    { name: 'generate_lead', params: { method: 'whatsapp', lead_source: 'assisted_page', item_name: 'viagra', pharmacist_assisted: true } });
  assert.deepEqual(ga4Event('$web_vitals', { $web_vitals_LCP_value: 1800 }), { name: 'web_vitals', params: { metric_name: 'LCP', metric_value: 1800 } });
  assert.deepEqual(ga4Event('$exception', { $exception_list: [{ type: 'TypeError', value: 'x is undefined' }] }), { name: 'exception', params: { description: 'TypeError: x is undefined', fatal: false } });
  assert.equal(ga4Event('$rageclick', {})?.name, 'rage_click');
  for (const event of ['$pageleave', 'cart_updated', '$snapshot']) assert.equal(ga4Event(event, {}), null);
});

test('Google reads the cleaned address, never a query string or the referrer path', () => {
  assert.deepEqual(ga4Page({ $current_url: `${origin}/products/insulin--PD1?q=insulin&utm_source=mail`, $pathname: '/products/insulin--PD1' }, 'https://www.google.com/search?q=insulin', origin),
    { page_location: `${origin}/products/insulin--PD1?utm_source=mail`, page_title: '/products/insulin--PD1', page_referrer: 'https://www.google.com/' });
});

test('the Google measurement ID is optional and a mistyped one only switches it off', () => {
  assert.equal(readWebEnvironment({}).GA4_MEASUREMENT_ID, undefined);
  assert.equal(readWebEnvironment({ GA4_MEASUREMENT_ID: 'G-ABC1234567' }).GA4_MEASUREMENT_ID, 'G-ABC1234567');
  assert.equal(readWebEnvironment({ GA4_MEASUREMENT_ID: 'UA-1234' }).GA4_MEASUREMENT_ID, undefined);
});

test('a dead link is counted by its section and cleaned words only, and a chat click carries where it sat', () => {
  const view = capture('not_found_viewed', { missing_section: 'brands', missing_term: 'viagra', assisted: true, locale: 'en', $current_url: `${origin}/brands/viagra?utm_term=x`, $pathname: '/brands/viagra', message: 'hello', phone: '971500000000' });
  assert.deepEqual(view?.properties, { missing_section: 'brands', missing_term: 'viagra', assisted: true, locale: 'en', $current_url: `${origin}/brands/viagra`, $pathname: '/brands/viagra' });
  assert.equal(capture('not_found_viewed', { missing_term: 'a@b.invalid', missing_section: 'https://evil.invalid' })?.properties.missing_term, undefined);
  assert.equal(capture('not_found_viewed', { missing_term: 'x'.repeat(61) })?.properties.missing_term, undefined);
  assert.equal(capture('not_found_viewed', { missing_term: 'فيجرا 50' })?.properties.missing_term, 'فيجرا 50');
  const attributes: Record<string, string> = { 'data-contact-source': 'not_found', 'data-missing-section': 'brands', 'data-missing-term': 'viagra', 'data-assisted': 'true' };
  assert.deepEqual(contactContext(name => attributes[name] ?? null), { contact_source: 'not_found', missing_term: 'viagra', missing_section: 'brands', assisted: true });
  assert.deepEqual(contactContext(() => null), {});
  assert.equal(contactContext(name => name === 'data-contact-source' ? 'search_empty' : name === 'data-missing-term' ? 'x'.repeat(61) : null).missing_term, undefined);
});

test('replay settings host: PostHog cloud hosts map to their assets host, anything else adds nothing', () => {
  assert.equal(analyticsAssetsOrigin('https://eu.i.posthog.com'), 'https://eu-assets.i.posthog.com');
  assert.equal(analyticsAssetsOrigin('https://us.i.posthog.com/'), 'https://us-assets.i.posthog.com');
  assert.equal(analyticsAssetsOrigin('https://stats.example.com'), undefined);
  assert.equal(analyticsAssetsOrigin('https://eu.i.posthog.com.evil.test'), undefined);
});

test('replay can start: project settings are fetched, feature flags and the CDN are not', async () => {
  const { analyticsOptions } = await import('../apps/web/src/lib/analytics/client');
  const options = analyticsOptions({ key: 'phc_test', host: 'https://eu.i.posthog.com', cookieless: false }, 'full');
  assert.equal(options.advanced_disable_flags, false);
  assert.equal(options.advanced_disable_feature_flags, true);
  assert.equal(options.advanced_disable_feature_flags_on_first_load, true);
  assert.equal(options.disable_external_dependency_loading, true);
  assert.equal(options.autocapture, false);
  assert.deepEqual(options.capture_performance, { web_vitals: true, network_timing: false });
  assert.equal(options.session_recording?.maskAllInputs, true);
});

test('an address instruction marks or clears an internal device', async () => {
  const { internalChoice } = await import('../apps/web/src/lib/analytics/internal');
  assert.equal(internalChoice('?internal=1'), true);
  assert.equal(internalChoice('?q=a&internal=0'), false);
  assert.equal(internalChoice('?internal=yes'), undefined);
  assert.equal(internalChoice(''), undefined);
});

test('without permission no replay or click fault leaves, but campaign page views still count', () => {
  const origin = 'https://alminapharmacy.com';
  for (const event of ['$snapshot', '$rageclick', '$dead_click']) {
    const safe = sanitizeCapture({ event, properties: {} }, origin);
    assert.ok(safe, `${event} is allowed with permission`);
    assert.equal(withoutPermission(safe), null, `${event} needs permission`);
  }
  const view = withoutPermission(sanitizeCapture({ event: '$pageview', properties: {
    $current_url: `${origin}/products/arencia-vitamin-c-booster-shot-30ml--PD7149?utm_source=meta&utm_medium=paid_social&utm_campaign=arencia_57&utm_content=image_v1&fbclid=secret`,
    utm_campaign: 'arencia_57', utm_content: 'image_v1' } }, origin));
  assert.equal(view?.properties.utm_campaign, 'arencia_57');
  assert.equal(view?.properties.utm_content, 'image_v1');
  assert.equal(view?.properties.$current_url, `${origin}/products/:product?utm_source=meta&utm_medium=paid_social&utm_campaign=arencia_57&utm_content=image_v1`);
});

test('checkout drop-off carries the name of the box and the reason, never what was typed', () => {
  const origin = 'https://alminapharmacy.com';
  const blocked = sanitizeCapture({ event: 'checkout_details_blocked', properties: { blocked_field: 'mobile', item_count: 2, value: '0501234567' } }, origin);
  assert.deepEqual(blocked?.properties, { blocked_field: 'mobile', item_count: 2 });
  assert.deepEqual(sanitizeCapture({ event: 'checkout_details_blocked', properties: { blocked_field: '0501234567' } }, origin)?.properties, {});
  assert.deepEqual(sanitizeCapture({ event: 'coupon_refused', properties: { error_code: 'COUPON_NOT_APPLICABLE', code: 'WELCOME15' } }, origin)?.properties, { error_code: 'COUPON_NOT_APPLICABLE' });
  assert.deepEqual(sanitizeCapture({ event: 'offers_choice', properties: { offers_place: 'order', offers_email: true, offers_whatsapp: false, email: 'a@example.test' } }, origin)?.properties, { offers_place: 'order', offers_email: true, offers_whatsapp: false });
  assert.deepEqual(sanitizeCapture({ event: 'reminder_requested', properties: { reminder_kind: 'cart' } }, origin)?.properties, { reminder_kind: 'cart' });
});

test('without permission a page fault is reported by kind and place in our code only', () => {
  const origin = 'https://alminapharmacy.com';
  const full = sanitizeCapture({ event: '$exception', properties: { distinct_id: '$posthog_cookieless', $cookieless_mode: true, $browser: 'Chrome', $raw_user_agent: 'Mozilla', $exception_level: 'error',
    $current_url: `${origin}/products/voltaren-d-50mg--PD6693?utm_source=meta`, $pathname: '/products/voltaren-d-50mg--PD6693', $referrer: 'https://www.google.com/', utm_source: 'meta', $exception_values: ['0501234567'],
    $exception_list: [{ type: 'TypeError', value: 'shopper@example.invalid is not a function', mechanism: { handled: false, synthetic: false }, stacktrace: { type: 'raw', frames: [
      { platform: 'web:javascript', filename: `${origin}/products/voltaren-d-50mg--PD6693`, function: 'inline', lineno: 1, colno: 2 },
      { platform: 'web:javascript', filename: `${origin}/_next/static/chunks/abc-123.js`, function: 'render', lineno: 1, colno: 7381, context_line: 'private' }] } }] } }, origin);
  assert.ok(JSON.stringify(full).includes('shopper@'), 'with permission the message is kept');
  const reduced = withoutPermission(full)!, text = JSON.stringify(reduced);
  for (const secret of ['shopper@', '0501234567', 'voltaren', 'google', 'utm_source', 'private', '$current_url']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(reduced.properties.$exception_list, [{ type: 'TypeError', value: 'Page fault', mechanism: { handled: false, synthetic: false }, stacktrace: { type: 'raw', frames: [
    { platform: 'web:javascript', filename: 'page', function: 'inline', lineno: 1, colno: 2, in_app: false },
    { platform: 'web:javascript', filename: `${origin}/_next/static/chunks/abc-123.js`, function: 'render', lineno: 1, colno: 7381, in_app: true }] } }]);
  const broken: { event: string; properties: Record<string, unknown> } = { event: '$exception', properties: { $exception_list: 'broken' } };
  assert.deepEqual(withoutPermission(broken)?.properties, { $exception_list: [] });
});

test('an order counts its source without permission, and only valid tags', () => {
  const origin = 'https://alminapharmacy.com';
  const order = withoutPermission(sanitizeCapture({ event: 'checkout_confirmed', properties: { value_aed: 114, order_source: 'meta', order_campaign: 'arencia_57', order_medium: 'call 0501234567', order_referrer: 'chatgpt.com' } }, origin));
  assert.deepEqual(order?.properties, { value_aed: 114, order_source: 'meta', order_campaign: 'arencia_57', order_referrer: 'chatgpt.com' });
});
