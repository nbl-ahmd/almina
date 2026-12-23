import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cloudinaryImage } from '../apps/web/src/lib/catalog/media';
import { readProduct, readCategory, productSlug, categorySlug, slugIdentity, displayPrice, decodeStoredCart, cartSchema, displayName, repeatsName } from '../apps/web/src/lib/catalog/model';
import { analyticsTerm, assistMessage, matchAssisted, missingTerm } from '../apps/web/src/lib/storefront/missing';
import { whatsappLink } from '../apps/web/src/lib/storefront/contact';
import { readWebEnvironment } from '@almina/config/env';
import { retainedCatalogQuery } from '../apps/api/src/modules/catalog/compatibility-reads';
import { liveCardPayments, paymentLine } from '../apps/web/src/lib/payments';
const category = { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', name: 'Skin Care' };
const raw = { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', product_id: 'PD0001', name: 'Daily Care', category, price: 25, stock: 4 };
test('retained catalog query reconstructs only bounded compatibility fields', () => {
  assert.equal(retainedCatalogQuery({}, 'products').limit, 30);
  assert.deepEqual(retainedCatalogQuery({ q: 'Literal [search]', filter: '[{"disabled":false}]', limit: '10', offset: '20' }, 'search').filter, { disabled: false });
  for (const query of [{ limit: '0' }, { limit: '101' }, { offset: '10001' }, { filter: '{"$where":"x"}' }, { filter: '{"category":{"$ne":null}}' },
    { q: ['one', 'two'] }, { disabledCat: 'yes' }, { cursor: 'arbitrary' }]) assert.throws(() => retainedCatalogQuery(query, 'search'));
  assert.throws(() => retainedCatalogQuery({ filter: '{"stock":1}' }, 'categories'));
  const filtered=retainedCatalogQuery({inStock:'true',minPrice:'5.50',maxPrice:'90',sort:'price-desc'},'products');
  assert.equal(filtered.inStock,true); assert.equal(filtered.minPrice,5.5); assert.equal(filtered.maxPrice,90); assert.equal(filtered.sort,'price-desc');
  for(const query of [{inStock:'yes'},{minPrice:'1e3'},{maxPrice:'1000000'},{minPrice:'20',maxPrice:'10'},{sort:'$where'}])
    assert.throws(()=>retainedCatalogQuery(query,'products'));
  assert.throws(()=>retainedCatalogQuery({inStock:'true'},'categories'));
});
test('old documents without new flags remain readable; disabled/orphan/malformed products do not leak', () => {
  assert.ok(readProduct(raw)); assert.ok(readCategory(category));
  for (const patch of [{ disabled: true }, { category: null }, { category: { ...category, disabled: true } }, { price: -1 }, { stock: -1 }]) assert.equal(readProduct({ ...raw, ...patch }), null);
  assert.equal(readCategory({ ...category, disabled: true }), null);
});
test('slugs distinguish duplicate names and resolve immutable legacy IDs across name changes', () => {
  const product = readProduct(raw)!;
  assert.equal(slugIdentity(productSlug(product)), 'PD0001');
  assert.notEqual(productSlug(product), productSlug({ ...product, product_id: 'PD0002' }));
  assert.equal(slugIdentity(productSlug({ ...product, name: 'Renamed!' })), 'PD0001');
  assert.equal(slugIdentity(categorySlug(category)), category._id);
  assert.equal(slugIdentity('bad/path'), null);
  for (const id of ['RECOVERED--001', '--leading', '001__trailing--', 'x'.repeat(80), 'b'.repeat(24)]) {
    assert.equal(slugIdentity(productSlug({ ...product, product_id: id, name: 'Name -- normalized' })), id);
  }
});
test('catalog, cart and schema presentation use active sale prices including zero', () => {
  const product = readProduct(raw)!;
  assert.equal(displayPrice({ ...product, sale: true, salePrice: 0 }), 0);
  assert.equal(displayPrice({ ...product, sale: false, salePrice: 20 }), 25);
  assert.equal(displayPrice({ ...product, salePrice: 20 }), 25);
  assert.equal(displayPrice({ ...product, sale: true, salePrice: 20 }), 20);
});
test('cart import discards client prices, stock, customer data and roles; malformed carts fail closed', () => {
  assert.deepEqual(decodeStoredCart(JSON.stringify([{ ...raw, quantity: 2, price: 0, role: 'admin', customer: 'private' }]), true), [{ id: raw._id, quantity: 2 }]);
  for (const raw of ['oops', '{}', '[{"id":"x","quantity":1}]', '[{"id":"bbbbbbbbbbbbbbbbbbbbbbbb","quantity":0}]']) assert.deepEqual(decodeStoredCart(raw), []);
  assert.equal(cartSchema.safeParse([{ id: raw._id, quantity: 1 }, { id: raw._id, quantity: 1 }]).success, false);
  assert.equal(cartSchema.safeParse([{ id: raw._id, quantity: 1000 }]).success, false);
});
test('permanent redirects default on and legacy origins must be credential-free HTTPS outside development', () => {
  assert.equal(readWebEnvironment({}).STOREFRONT_REDIRECTS_VERIFIED, true);
  assert.equal(readWebEnvironment({ STOREFRONT_REDIRECTS_VERIFIED: 'true' }).STOREFRONT_REDIRECTS_VERIFIED, true);
  assert.throws(() => readWebEnvironment({ STOREFRONT_REDIRECTS_VERIFIED: 'yes' }));
  assert.throws(() => readWebEnvironment({ LEGACY_API_ORIGIN: 'https://user:password@example.invalid' }));
  assert.throws(() => readWebEnvironment({ APP_ENV: 'staging', NODE_ENV: 'production', WEB_ORIGIN: 'https://web.example.invalid', API_ORIGIN: 'https://api.example.invalid', LEGACY_API_ORIGIN: 'http://localhost:4100' }));
});
test('recovered Cloudinary images are restricted to the configured account and raster upload assets', () => {
  const url = 'https://res.cloudinary.com/synthetic/image/upload/v1/care.webp';
  assert.equal(cloudinaryImage(url, 'synthetic'), url);
  for (const value of [url.replace('/synthetic/', '/other/'), url + '?token=private', url.replace('.webp', '.svg'),
    url.replace('https:', 'http:'), url.replace('res.cloudinary.com', 'untrusted.example'), url.replace('/upload/', '/fetch/'),
    url.replace('/v1/', '/%2e%2e/'), url.replace('https://', 'https://user:password@')]) {
    assert.equal(cloudinaryImage(value, 'synthetic'), null);
  }
  assert.equal(cloudinaryImage(url, undefined), null);
});

test('horizontal rails are positioned so absolutely positioned labels cannot stretch the page sideways', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../apps/web/src/app/(storefront)/storefront-pages.css', import.meta.url), 'utf8');
  // Screen-reader labels (position: absolute) inside an unpositioned scroller escape its clip and widened the homepage to 944px at 390px.
  const rule = css.match(/\.storefront-shell :is\(([^)]*)\)\s*\{\s*position:\s*relative/);
  assert.ok(rule, 'rail positioning rule is missing');
  for (const rail of ['.overflow-x-auto', '.home-categories', '.brand-rail', '.home-compact-grid', '.catalog-category-links']) assert.ok(rule[1]!.includes(rail), rail);
});

test('the looked-for words come from the address and nothing else', () => {
  assert.deepEqual(missingTerm('/brands/viagra'), { section: 'brands', term: 'viagra' });
  assert.deepEqual(missingTerm('/products/viagra-50-mg-30-tablets--PD6589'), { section: 'products', term: 'viagra 50 mg 30 tablets' });
  assert.deepEqual(missingTerm('/ar/shop/%D9%81%D9%8A%D8%AC%D8%B1%D8%A7'), { section: 'categories', term: 'فيجرا' });
  assert.equal(missingTerm('/categories/64b7f0c2a1b2c3d4e5f60718'), null);
  assert.equal(missingTerm('/wp-admin/setup.php'), null);
  assert.equal(missingTerm('/brands/%E0%A4%A'), null);
  assert.equal(missingTerm('/brands/12345'), null);
  assert.equal(missingTerm('/'), null);
});
test('markup, links and long text in an address cannot reach the message', () => {
  const found = missingTerm('/brands/%3Cscript%3Ealert(1)%3C%2Fscript%3E-https%3A%2F%2Fevil.test%2F' + 'a'.repeat(200))!;
  assert.match(found.term, /^[\p{L}\p{N} ]{1,60}$/u);
  const message = assistMessage('en', found.term, 'search');
  assert.doesNotMatch(message, /[<>()]|https?:/);
});
test('the message names what they looked for, in English and Arabic, or stays general', () => {
  assert.equal(assistMessage('en', 'viagra'), "Hi Al Mina Pharmacy, I couldn't find the product I was looking for on your website. Can you help me?");
  assert.doesNotMatch(assistMessage('en', 'viagra'), /viagra/i);
  assert.doesNotMatch(assistMessage('ar', 'فيجرا'), /فيجرا/);
  assert.match(assistMessage('en', 'panadol', 'search'), /looking for panadol/);
  assert.match(assistMessage('ar', 'فيجرا', 'search'), /فيجرا/);
  assert.doesNotMatch(assistMessage('en', null), /undefined|null/);
  assert.match(assistMessage('en', 'panadol', 'stock'), /is panadol available/);
});
test('listed items match whole words, in order, in either language', () => {
  const items = [{ name: 'Viagra' }, { name: 'Sildenafil citrate', nameAr: 'سيلدينافيل' }];
  assert.equal(matchAssisted('viagra 50 mg 30 tablets', items)?.name, 'Viagra');
  assert.equal(matchAssisted('sildenafil citrate 100', items)?.name, 'Sildenafil citrate');
  assert.equal(matchAssisted('سيلدينافيل', items)?.name, 'Sildenafil citrate');
  assert.equal(matchAssisted('sildenafil', items), undefined);
  assert.equal(matchAssisted('viagrax', items), undefined);
  assert.equal(matchAssisted('cerave cream', items), undefined);
});
test('the chat link uses the configured number and carries the message', () => {
  const url = new URL(whatsappLink(null, assistMessage('en', 'viagra')));
  assert.equal(url.hostname, 'wa.me');
  assert.match(url.pathname, /^\/971504825007$/);
  assert.equal(url.searchParams.get('text'), "Hi Al Mina Pharmacy, I couldn't find the product I was looking for on your website. Can you help me?");
  assert.equal(new URL(whatsappLink({ verified: true, whatsapp: '971500000000' }, 'x')).pathname, '/971500000000');
});
test('the words counted are cleaned, medicine names included by the owner\'s decision', () => {
  assert.equal(analyticsTerm('Viagra 50 mg'), 'viagra 50 mg');
  assert.equal(analyticsTerm('a@b.invalid <b>'), 'a b invalid b');
  assert.equal(analyticsTerm('x'.repeat(100)).length, 60);
});

test('units an import capitalised are shown correctly, and nothing else in a name changes', () => {
  assert.equal(displayName('Arencia Vitamin C Booster Shot 30Ml'), 'Arencia Vitamin C Booster Shot 30ml');
  assert.equal(displayName('Fenugreek 610Mg Capsules 100S'), 'Fenugreek 610mg Capsules 100S');
  assert.equal(displayName('Syringe 0.3Ml 30Gx8Mm 100s'), 'Syringe 0.3ml 30Gx8mm 100s');
  for (const name of ['Mg Plus 30 Tablets', 'Lotion SPF 50 90ML', '3 Mgr Pack', 'Daily Care']) assert.equal(displayName(name), name);
  const shown = readProduct({ ...raw, name: 'Booster Shot 30Ml' })!;
  assert.equal(shown.name, 'Booster Shot 30ml');
  assert.equal(productSlug(shown), 'booster-shot-30ml--PD0001', 'the address stays the same');
});
test('text that only repeats the product name is recognised', () => {
  const name = 'Arencia Vitamin C Booster Shot 30ml';
  for (const text of ['Arencia Vitamin C Booster Shot 30Ml', '30 ml', '']) assert.equal(repeatsName(name, text), true, text);
  for (const text of ['50ml', 'A light daily serum.', '0ml']) assert.equal(repeatsName(name, text), false, text);
});
test('the product page names cards only when live card payment is really available', () => {
  assert.equal(liveCardPayments({ data: { available: true, testMode: false } }), true);
  for (const value of [{ data: { available: true, testMode: true } }, { data: { available: false, testMode: false } }, { data: {} }, {}, null, 'yes']) assert.equal(liveCardPayments(value), false);
  assert.match(paymentLine('en', true), /cash on delivery or by card/);
  for (const locale of ['en', 'ar'] as const) assert.doesNotMatch(paymentLine(locale, false), /card|بطاقة/);
});
