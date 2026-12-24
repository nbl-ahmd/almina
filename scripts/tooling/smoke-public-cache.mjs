// Freshness of the cacheable public pages against a compiled storefront (PUBLIC_PAGE_CACHE=1 build) and a synthetic API:
// a cached page keeps serving until staff purge its tag, a purge makes the next request show the change, an outage never
// stores an empty page, and the purge endpoint refuses anyone who is not signed in as an admin. No database, no secrets.
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createStorefrontFixture } from './storefront-fixture.mjs';

const root = new URL('../../', import.meta.url);
const require = createRequire(new URL('apps/web/package.json', root));
const { server: fixture } = createStorefrontFixture();
const state = { stock: 4, price: 25, feeMinor: 1000, brands: ['Alpha Brand', 'Daily Care'], extraCategory: false, down: false, coldSearches: null, shelf: null };
// A throwaway value for this run only.
const purgeSecret = 'smoke-'.padEnd(48, 'x');
const adminId = 'a1a1a1a1a1a1a1a1a1a1a1a1';
// The synthetic API: the shared fixture, with the few answers this test changes layered on top.
const api = createHttpServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const json = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (url.pathname === '/api/v1/auth/me') return json(200, { data: { id: adminId, username: 'fixture-admin', name: 'Fixture Admin', role: 'admin', cities: [] }, requestId: '00000000-0000-4000-8000-000000000000' });
  if (state.down) return json(503, { error: { code: 'SERVICE_UNAVAILABLE' } });
  if (url.pathname === '/api/v1/growth/shipping') return json(200, { data: { active: true, version: 'v', currency: 'AED', vatMode: 'inclusive', vatRateBps: 500, minimumOrderMinor: 0, cancellationRestocks: true,
    delivery: [{ emirate: 'Ras Al Khaimah', feeMinor: state.feeMinor, freeAboveMinor: 10000 }] } });
  if (url.pathname === '/api/v1/growth/brands') return json(200, { data: state.brands });
  // A published homepage layout with one staff-made shelf after a built-in one, as on the live shop.
  if (url.pathname === '/api/v1/growth/home-layout' && state.shelf) return json(200, { data: { locale: url.searchParams.get('locale'), published: true, revision: 1, sections: [
    { type: 'builtin', key: 'essentials', id: 'essentials', enabled: true },
    { type: 'products', id: 'smoke-shelf', enabled: true, title: 'Smoke shelf', subtitle: '', background: 'none', viewAllHref: '', banner: null, startsAt: null, endsAt: null, source: { kind: 'brand', brand: 'Smoke Shelf Brand' }, limit: 8 },
  ] } });
  if (url.pathname === '/api/v1/search' && state.shelf) {
    if (url.searchParams.get('q') === 'Smoke Shelf Brand') { state.shelf.asked(); if (state.shelf.fails) return json(503, { error: { code: 'SERVICE_UNAVAILABLE' } }); }
    // The built-in shelves' searches answer only once the staff-made shelf has asked too (or after three seconds).
    else if (await Promise.race([state.shelf.started.then(() => false), delay(3000, true, { ref: false })])) state.shelf.late = true;
  }
  // Reviews, so the product page renders its review section and rating, not only the empty state.
  if (url.pathname === '/api/v1/growth/reviews') return json(200, { data: { items: [{ rating: 5, displayName: 'Synthetic', title: 'Works well', body: 'A synthetic review.', createdAt: '2026-12-01T00:00:00.000Z', verifiedPurchase: true }], ratingCount: 1, average: 5 } });
  const upstream = await fetch(new URL(url.pathname + url.search, `http://127.0.0.1:${fixture.address().port}`), { method: req.method });
  let body = await upstream.text();
  // Every product the fixture returns carries the test brand and the current test price.
  const decorate = value => Array.isArray(value) ? value.map(decorate) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decorate(item)])).product_id !== undefined ? { ...Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decorate(item)])), brand: 'Daily Care', price: state.price, stock: state.stock, sale: false, salePrice: 0 } : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decorate(item)])) : value;
  if (/^\/api\/products|^\/api\/v1\/search/.test(url.pathname)) body = JSON.stringify(decorate(JSON.parse(body)));
  // The product page's other branches: a product family with a variant, and the reminder sign-up for reviewed general products.
  if (/^\/api\/products\/details\//.test(url.pathname)) {
    let detail; try { detail = JSON.parse(body); } catch { detail = null; } const family = { familyKey: 'synthetic-family', familyName: 'Daily Care', familyBrand: 'Daily Care', familyForm: 'Cream', familyStrength: '50 ml', productType: 'general', contentReviewed: true, variantSize: 'Small' };
    if (detail?.product) { Object.assign(detail.product, family); detail.variants = [{ ...detail.product }, { ...detail.product, _id: 'dddddddddddddddddddddddd', product_id: 'PD0002', variantSize: 'Large' }]; }
    if (detail) body = JSON.stringify(detail);
  }
  // An address the catalogue listed under an earlier name: it is known to the proxy but is no longer the product's own address.
  if (url.pathname === '/api/v1/catalog/sitemap' && url.searchParams.get('kind') === 'products') {
    const page = JSON.parse(body); page.data.items.push({ id: 'eeeeeeeeeeeeeeeeeeeeeeee', productId: 'PD0001', name: 'Renamed Earlier' }); body = JSON.stringify(page);
  }
  if (url.pathname === '/api/category' && state.extraCategory) body = JSON.stringify([...JSON.parse(body), { _id: 'ffffffffffffffffffffffff', name: 'Fresh Shelf', disabled: false }]);
  // A freshly started API: the first answer to each search is "unavailable" (still a 200), the next one is real.
  if (url.pathname === '/api/v1/search' && state.coldSearches && !state.coldSearches.has(url.search)) {
    state.coldSearches.add(url.search);
    const cold = JSON.parse(body); cold.data.unavailable = true; cold.data.products = []; body = JSON.stringify(cold);
  }
  res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'application/json' }); res.end(body);
});
let web;
async function freePort() {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}
try {
  fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening');
  api.listen(0, '127.0.0.1'); await once(api, 'listening');
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  web = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: fileURLToPath(new URL('apps/web/', root)), stdio: process.env.SMOKE_DEBUG ? 'inherit' : 'ignore',
    env: { AL_MINA_ISOLATED_BUILD: process.env.AL_MINA_ISOLATED_BUILD, AL_MINA_VERIFICATION_TAG: process.env.AL_MINA_VERIFICATION_TAG, APP_ENV: 'development', NODE_ENV: 'production', WEB_ORIGIN: origin, API_ORIGIN: `http://127.0.0.1:${api.address().port}`,
      LEGACY_API_ORIGIN: `http://127.0.0.1:${api.address().port}`, STOREFRONT_REDIRECTS_VERIFIED: 'true', NEXT_TELEMETRY_DISABLED: '1', PUBLIC_PAGE_CACHE: '1', CATALOG_PURGE_SECRET: purgeSecret },
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (web.exitCode !== null) throw new Error('Compiled storefront did not start');
    try { if ((await fetch(`${origin}/cart`)).ok) break; } catch { /* startup */ }
    await delay(100);
  }
  const get = async path => { const response = await fetch(`${origin}${path}`); return { status: response.status, cache: response.headers.get('x-nextjs-cache'), html: await response.text() }; };
  const purge = (kind, headers = {}) => fetch(`${origin}/api/catalog/revalidate`, { method: 'POST', body: JSON.stringify({ kind }),
    headers: { origin, 'x-csrf-protection': '1', 'content-type': 'application/json', cookie: 'almina_staff=fixture', ...headers } });

  // Start from nothing: an earlier run leaves pages in the build's disk cache.
  for (const kind of ['growth', 'categories', 'products']) assert.equal((await purge(kind)).status, 200);

  // 1. A cached page keeps serving what it had until its tag is purged.
  const shipping = await get('/shipping');
  assert.equal(shipping.status, 200); assert.ok(shipping.html.includes('AED 10.00'));
  state.feeMinor = 2000;
  const stillCached = await get('/shipping');
  assert.equal(stillCached.cache, 'HIT'); assert.ok(stillCached.html.includes('AED 10.00') && !stillCached.html.includes('AED 20.00'), 'The cached page does not change before a purge');

  // 2. Only a signed-in admin can purge.
  assert.equal((await purge('growth', { cookie: '' })).status, 401, 'No session, no purge');
  assert.equal((await purge('growth', { origin: 'https://evil.example' })).status, 403, 'A foreign origin cannot purge');
  assert.equal((await get('/shipping')).html.includes('AED 10.00'), true, 'Refused purges leave the cache alone');

  // 3. A purge of the content tag makes the next request show the change, then the new copy is cached again.
  assert.equal((await purge('growth')).status, 200);
  const refreshed = await get('/shipping');
  assert.ok(refreshed.html.includes('AED 20.00') && !refreshed.html.includes('AED 10.00'), 'The next request after a purge shows the change');
  assert.equal((await get('/shipping')).cache, 'HIT');

  // 4. The same tag refreshes every page that carries it: the brand list and the category list.
  const brands = await get('/brands');
  assert.ok(brands.html.includes('Alpha Brand') && !brands.html.includes('Beta Brand'));
  state.brands = ['Alpha Brand', 'Daily Care', 'Beta Brand'];
  assert.ok(!(await get('/brands')).html.includes('Beta Brand'), 'Cached until purged');
  assert.equal((await purge('growth')).status, 200);
  assert.ok((await get('/brands')).html.includes('Beta Brand'), 'Brands refresh on a content purge');
  assert.ok(!(await get('/categories')).html.includes('Fresh Shelf'));
  state.extraCategory = true;
  assert.equal((await purge('categories')).status, 200);
  assert.ok((await get('/categories')).html.includes('Fresh Shelf'), 'Categories refresh on a category purge');

  // 5. Stock and price changes purge the products tag, which every cached page carries.
  await get('/brands'); assert.equal((await get('/brands')).cache, 'HIT');
  assert.equal((await purge('products')).status, 200);
  assert.notEqual((await get('/brands')).cache, 'HIT', 'A product purge regenerates the brand list');

  // 5b. A price change shows on a cached category listing and brand page only after the product purge; the checkout price is not read from either.
  const slug = '/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa';
  assert.equal((await purge('products')).status, 200);
  const listed = await get(slug);
  assert.equal(listed.status, 200); assert.ok(listed.html.includes('25.00'), 'listing shows the current price');
  state.price = 31;
  assert.ok((await get(slug)).html.includes('25.00') && !(await get(slug)).html.includes('31.00'), 'cached until purged');
  assert.equal((await purge('products')).status, 200);
  const repriced = await get(slug);
  assert.ok(repriced.html.includes('31.00') && !repriced.html.includes('25.00'), 'a product purge refreshes the listing');
  const brandPage = await get('/brands/daily-care');
  assert.equal(brandPage.status, 200, 'a known brand renders from its twin'); assert.ok(brandPage.html.includes('31.00'));
  state.price = 40;
  assert.equal((await purge('products')).status, 200);
  assert.ok((await get('/brands/daily-care')).html.includes('40.00'), 'a product purge refreshes the brand page');
  // A category the catalogue does not have is never stored: it renders per request every time.
  const unknown = await fetch(`${origin}/categories/nothing--bbbbbbbbbbbbbbbbbbbbbbbb`);
  assert.equal(unknown.status, 404); assert.equal(unknown.headers.get('x-nextjs-cache'), null); assert.equal(unknown.headers.get('cache-control'), 'private, no-store');

  // 5c. The home page's shelves follow the same rule.
  assert.equal((await purge('products')).status, 200);
  const home = await get('/');
  assert.equal(home.status, 200); assert.ok(home.html.includes('40.00'), 'the home page shows the current price');
  state.price = 55;
  assert.ok(!(await get('/')).html.includes('55.00'), 'the home page is cached until purged');
  assert.equal((await purge('products')).status, 200);
  assert.ok((await get('/')).html.includes('55.00'), 'a product purge refreshes the home page');
  state.price = 40;
  assert.equal((await purge('products')).status, 200);

  // 5c-2. A search that is briefly unavailable (the API has just restarted) must not take the home page down.
  assert.equal((await purge('products')).status, 200);
  state.coldSearches = new Set();
  const cold = await get('/');
  assert.ok(state.coldSearches.size > 0, 'the home page runs searches of its own');
  assert.equal(cold.status, 200, 'a degraded search is asked again, not turned into an error page');
  state.coldSearches = null;
  assert.equal((await purge('products')).status, 200);

  // 5c-3. A staff-made shelf is requested together with the built-in shelves: waiting for them first doubled the time an uncached home
  // page took. If that shelf cannot be read the render fails as a whole, and the server keeps running.
  const shelf = fails => { let asked; const started = new Promise(resolve => { asked = resolve; }); return { asked, started, fails, late: false }; };
  state.shelf = shelf(false);
  for (const kind of ['growth', 'products']) assert.equal((await purge(kind)).status, 200);
  assert.equal((await get('/')).status, 200);
  assert.equal(state.shelf.late, false, 'the staff-made shelf does not wait for the built-in shelves');
  state.shelf = shelf(true);
  assert.equal((await purge('products')).status, 200);
  const brokenShelf = await get('/');
  assert.ok(brokenShelf.status >= 500 || brokenShelf.cache !== 'HIT', 'a failed staff-made shelf is never stored');
  assert.ok(!brokenShelf.html.includes('Smoke shelf</h2>'), 'a failed staff-made shelf never renders as an empty one');
  state.shelf = null;
  for (const kind of ['growth', 'products']) assert.equal((await purge(kind)).status, 200);
  assert.equal((await get('/')).status, 200, 'the home page recovers and the server is still running');
  assert.equal(web.exitCode, null);

  // 5d. The API purges by signature when it changes stock itself (a Stripe restock): products and categories only, never growth.
  const signedPurge = (kind, { secret = purgeSecret, age = 0, body = JSON.stringify({ kind }) } = {}) => {
    const timestamp = String(Math.floor(Date.now() / 1000) - age);
    return fetch(`${origin}/api/catalog/revalidate`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-almina-purge-timestamp': timestamp,
      'x-almina-purge-signature': createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') } });
  };
  assert.equal((await purge('products')).status, 200);
  assert.ok((await get('/')).html.includes('40.00'));
  state.price = 61;
  assert.ok(!(await get('/')).html.includes('61.00'), 'cached until purged');
  assert.equal((await signedPurge('products', { secret: 'wrong-'.padEnd(48, 'y') })).status, 401, 'A wrong signature never purges');
  assert.equal((await signedPurge('products', { age: 3600 })).status, 401, 'A stale signature never purges');
  assert.equal((await signedPurge('growth')).status, 403, 'A signature cannot purge growth content');
  assert.ok(!(await get('/')).html.includes('61.00'), 'Refused purges leave the cache alone');
  assert.equal((await signedPurge('products')).status, 200);
  assert.ok((await get('/')).html.includes('61.00'), 'A signed purge refreshes product pages');
  state.price = 40;
  assert.equal((await purge('products')).status, 200);

  // 5e. A product page shows the same rules as the lists: price and stock change only after a purge, and an outage stores nothing.
  const productPage = '/products/daily-care--PD0001';
  assert.equal((await purge('products')).status, 200);
  const productFirst = await get(productPage);
  assert.equal(productFirst.status, 200); assert.ok(productFirst.html.includes('40.00') && productFirst.html.includes('In stock') && !productFirst.html.includes('Out of stock'));
  state.price = 47; state.stock = 0;
  const productCached = await get(productPage);
  assert.equal(productCached.cache, 'HIT'); assert.ok(productCached.html.includes('40.00') && !productCached.html.includes('47.00') && !productCached.html.includes('Out of stock'), 'cached until purged');
  assert.equal((await purge('products')).status, 200);
  const productFresh = await get(productPage);
  assert.ok(productFresh.html.includes('47.00') && productFresh.html.includes('Out of stock'), 'a product purge refreshes price and stock');
  // A signed purge from the API (a restock) does the same.
  state.stock = 4;
  assert.equal((await signedPurge('products')).status, 200);
  assert.ok((await get(productPage)).html.includes('In stock'), 'a signed purge refreshes the product page');
  // The product's other branches render from the twin too: a family with a variant, reviews and the reminder sign-up.
  const rich = await get(productPage);
  assert.equal(rich.status, 200); assert.ok(rich.html.includes('Large'), 'the family variant renders'); assert.ok(rich.html.includes('A synthetic review.'), 'the review renders'); assert.ok(!/nonce="/.test(rich.html), 'no per-visitor markup');
  // An address listed under an earlier name (stale in the proxy's list after a rename) renders the product from the twin without
  // redirecting, with its canonical link naming the right address; a cached redirect would carry two Location headers.
  for (let attempt = 0; attempt < 2; attempt++) {
    const old = await fetch(`${origin}/products/renamed-earlier--PD0001`, { redirect: 'manual' });
    assert.equal(old.status, 200, 'a stale listed address renders'); const oldHtml = await old.text();
    assert.ok(oldHtml.includes(`rel="canonical" href="${origin}${productPage}"`) || oldHtml.includes(`href="${origin}${productPage}"`), 'its canonical link names the canonical address');
    assert.ok(!/nonce="/.test(oldHtml), 'from the shared twin');
  }
  // A product the catalogue does not list never gets a stored page.
  const unlisted = await fetch(`${origin}/products/nothing--PD9999`);
  assert.equal(unlisted.status, 404); assert.equal(unlisted.headers.get('x-nextjs-cache'), null);
  state.price = 40;
  assert.equal((await purge('products')).status, 200);
  state.down = true;
  const productOutage = await get(productPage);
  assert.ok(productOutage.status >= 500 || productOutage.cache !== 'HIT', 'a failed read does not serve a stored product page');
  assert.ok(!productOutage.html.includes('Daily care product description.') || productOutage.status >= 500 || productOutage.cache !== 'HIT');
  state.down = false;
  assert.ok((await get(productPage)).html.includes('40.00'), 'the product page recovers with real content');

  // 6. An outage after a purge fails the request; nothing empty or partial is stored, and recovery shows the real page.
  state.brands = ['Alpha Brand', 'Daily Care', 'Beta Brand', 'Gamma Brand'];
  assert.equal((await purge('growth')).status, 200);
  state.down = true;
  const outage = await get('/brands');
  assert.equal(outage.status, 500, 'A failed read fails the render');
  assert.ok(!outage.html.includes('No brands to show right now'), 'An outage never renders as an empty list');
  state.down = false;
  const recovered = await get('/brands');
  assert.equal(recovered.status, 200); assert.ok(recovered.html.includes('Gamma Brand'), 'The page recovers with real content');
  // The home page too: one failed shelf read fails the render, so no empty shelf is stored.
  assert.equal((await purge('products')).status, 200);
  state.down = true;
  const homeOutage = await get('/');
  assert.ok(homeOutage.status >= 500 || homeOutage.cache !== 'HIT', 'a failed read does not serve a stored home page');
  assert.ok(!homeOutage.html.includes('The catalogue is taking a moment'), 'an outage never renders as an empty home page');
  state.down = false;
  assert.ok((await get('/')).html.includes('40.00'), 'the home page recovers with real content');
  // The same for a listing: nothing partial is stored, and the proxy's address check never blocks while the API is down.
  assert.equal((await purge('products')).status, 200);
  state.down = true;
  const listingOutage = await get(slug);
  assert.ok(listingOutage.status >= 500 || listingOutage.status === 200 && listingOutage.cache !== 'HIT', 'a failed read does not serve a stored empty listing');
  assert.ok(!listingOutage.html.includes('No products found'), 'an outage never renders as an empty listing');
  state.down = false;
  assert.ok((await get(slug)).html.includes('40.00'), 'the listing recovers with real content');
  console.log('Public page cache freshness passed: serve until purge, purge refreshes, refused purges change nothing, outage never cached.');
} finally {
  web?.kill();
  fixture.close(); api.close();
}
