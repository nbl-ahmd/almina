// Freshness of the cacheable public pages against a compiled storefront (PUBLIC_PAGE_CACHE=1 build) and a synthetic API:
// a cached page keeps serving until staff purge its tag, a purge makes the next request show the change, an outage never
// stores an empty page, and the purge endpoint refuses anyone who is not signed in as an admin. No database, no secrets.
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createStorefrontFixture } from './storefront-fixture.mjs';

const root = new URL('../../', import.meta.url);
const require = createRequire(new URL('apps/web/package.json', root));
const { server: fixture } = createStorefrontFixture();
const state = { feeMinor: 1000, brands: ['Alpha Brand'], extraCategory: false, down: false };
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
  const upstream = await fetch(new URL(url.pathname + url.search, `http://127.0.0.1:${fixture.address().port}`), { method: req.method });
  let body = await upstream.text();
  if (url.pathname === '/api/category' && state.extraCategory) body = JSON.stringify([...JSON.parse(body), { _id: 'ffffffffffffffffffffffff', name: 'Fresh Shelf', disabled: false }]);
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
    cwd: fileURLToPath(new URL('apps/web/', root)), stdio: 'ignore',
    env: { AL_MINA_ISOLATED_BUILD: process.env.AL_MINA_ISOLATED_BUILD, APP_ENV: 'development', NODE_ENV: 'production', WEB_ORIGIN: origin, API_ORIGIN: `http://127.0.0.1:${api.address().port}`,
      LEGACY_API_ORIGIN: `http://127.0.0.1:${api.address().port}`, STOREFRONT_REDIRECTS_VERIFIED: 'true', NEXT_TELEMETRY_DISABLED: '1', PUBLIC_PAGE_CACHE: '1' },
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
  state.brands = ['Alpha Brand', 'Beta Brand'];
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

  // 6. An outage after a purge fails the request; nothing empty or partial is stored, and recovery shows the real page.
  state.brands = ['Alpha Brand', 'Beta Brand', 'Gamma Brand'];
  assert.equal((await purge('growth')).status, 200);
  state.down = true;
  const outage = await get('/brands');
  assert.equal(outage.status, 500, 'A failed read fails the render');
  assert.ok(!outage.html.includes('No brands to show right now'), 'An outage never renders as an empty list');
  state.down = false;
  const recovered = await get('/brands');
  assert.equal(recovered.status, 200); assert.ok(recovered.html.includes('Gamma Brand'), 'The page recovers with real content');
  console.log('Public page cache freshness passed: serve until purge, purge refreshes, refused purges change nothing, outage never cached.');
} finally {
  web?.kill();
  fixture.close(); api.close();
}
