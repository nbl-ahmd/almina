import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { fileURLToPath, URLSearchParams } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createStorefrontFixture } from './storefront-fixture.mjs';
const root = new URL('../../', import.meta.url);
const require = createRequire(new URL('apps/web/package.json', root));
const { server: fixture, requests } = createStorefrontFixture();
let web;
async function freePort() {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}
try {
  fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening');
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  web = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: fileURLToPath(new URL('apps/web/', root)), stdio: process.env.SMOKE_DEBUG ? 'inherit' : 'ignore',
    env: { AL_MINA_ISOLATED_BUILD: process.env.AL_MINA_ISOLATED_BUILD, APP_ENV: 'development', NODE_ENV: 'production', WEB_ORIGIN: origin, API_ORIGIN: `http://127.0.0.1:${fixture.address().port}`, STOREFRONT_REDIRECTS_VERIFIED: 'true', NEXT_TELEMETRY_DISABLED: '1', PUBLIC_PAGE_CACHE: process.env.PUBLIC_PAGE_CACHE },
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (web.exitCode !== null) throw new Error('Compiled storefront did not start');
    try { if ((await fetch(`${origin}/cart`)).ok) break; } catch { /* startup */ }
    await delay(100);
  }
  for (const [path, text] of [['/', 'Your everyday essentials'], ['/products', 'Daily Care'], ['/products/daily-care--PD0001', 'Daily care product description.'], ['/categories', 'Skin Care'], ['/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa', 'Daily Care'], ['/offers', 'Daily Care'], ['/search?q=Daily', 'Daily Care'], ['/cart', 'Your cart'], ['/checkout', 'Ordering is not available in this preview.']]) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 200, path); assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.ok((await response.text()).includes(text), `SSR content absent for ${path}`);
  }
  // Coarse hosted-CI regression budget for synthetic SSR routes, not a production
  // latency SLO. Keep checkout in the sample while ordering remains disabled.
  const performanceRoutes = ['/', '/products', '/search?q=Daily', '/products/daily-care--PD0001', '/checkout'];
  const timings = new Map(performanceRoutes.map(path => [path, []]));
  for (let sample = 0; sample < 5; sample++) {
    for (const path of performanceRoutes) {
      const started = performance.now();
      const response = await fetch(`${origin}${path}`);
      assert.equal(response.status, 200, `performance route ${path}`);
      await response.arrayBuffer();
      timings.get(path).push(performance.now() - started);
    }
  }
  const p95 = Object.fromEntries([...timings].map(([path, values]) => {
    values.sort((a, b) => a - b);
    return [path, Math.round(values[Math.ceil(values.length * 0.95) - 1])];
  }));
  assert.ok(Object.values(p95).every(duration => duration < 5000), `Synthetic SSR p95 exceeded 5000ms: ${JSON.stringify(p95)}`);
  console.log(`Synthetic SSR p95 (ms): ${JSON.stringify(p95)}`);
  assert.match(await (await fetch(`${origin}/robots.txt`)).text(), /Disallow: \//);
  for (const path of ['/sitemap.xml', '/sitemaps/products/first.xml']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 200);
    assert.ok(!(await response.text()).includes('<loc>'), 'Previews must not submit catalog URLs');
  }
  const secure = await fetch(`${origin}/cart`, { headers: { 'x-nonce': 'caller-selected-nonce' } });
  const csp = secure.headers.get('content-security-policy');
  assert.ok(csp?.includes("frame-ancestors 'none'"));
  assert.ok(!csp.includes("'unsafe-eval'"));
  assert.ok(!csp.split(';').find(part => part.trim().startsWith('script-src')).includes("'unsafe-inline'"));
  assert.ok(!csp.split(';').find(part => part.trim().startsWith('style-src ')).includes("'unsafe-inline'"), 'Compiled production-mode pages retain nonce-only style elements');
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonce && nonce !== 'caller-selected-nonce');
  const secureHtml = await secure.text();
  for (const match of secureHtml.matchAll(/<script\b([^>]*)>/g)) {
    assert.ok(match[1].includes(`nonce="${nonce}"`), 'Every framework script must carry the response nonce');
  }
  for (const header of ['x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy']) assert.ok(secure.headers.has(header));
  assert.ok(secure.headers.get('cache-control').includes('no-store'));
  const secondSecure = await fetch(`${origin}/cart`);
  assert.notEqual(secondSecure.headers.get('content-security-policy').match(/'nonce-([^']+)'/)?.[1], nonce);
  // Cacheable public pages: /about is served from its per-locale static twin with a shared (nonce-free) policy. Every other
  // page above keeps the strict nonce policy and private, no-store.
  const about = await fetch(`${origin}/about`);
  assert.equal(about.status, 200);
  const aboutPolicy = about.headers.get('content-security-policy');
  const aboutScripts = aboutPolicy.split(';').find(part => part.trim().startsWith('script-src')).trim();
  assert.equal(aboutScripts, "script-src 'self' 'unsafe-inline'", 'Cacheable pages allow inline scripts and carry no nonce or strict-dynamic');
  assert.ok(!/nonce-/.test(aboutPolicy), 'A shared page must not carry a nonce anywhere in its policy');
  const strictOther = secure.headers.get('content-security-policy').split(';').map(part => part.trim());
  const aboutOther = aboutPolicy.split(';').map(part => part.trim());
  for (const directive of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "style-src-attr 'unsafe-inline'"]) {
    assert.ok(aboutOther.includes(directive) && strictOther.includes(directive), `Directive unchanged on cacheable pages: ${directive}`);
  }
  assert.ok(!about.headers.get('cache-control')?.includes('no-store'), 'Cacheable pages must not be marked no-store');
  assert.ok(/s-maxage=\d+/.test(about.headers.get('cache-control') ?? ''), 'Cacheable pages carry a shared-cache lifetime');
  assert.equal(about.headers.get('set-cookie'), null, 'A shared page never sets a cookie');
  assert.equal(about.headers.get('x-robots-tag'), 'noindex, nofollow');
  const aboutHtml = await about.text();
  assert.ok(aboutHtml.includes('A little more care for your everyday.') && aboutHtml.includes('lang="en"'));
  assert.ok(!/nonce="/.test(aboutHtml), 'No nonce attribute in shared HTML');
  assert.ok(!aboutHtml.includes('data-customer-session'), 'A shared page cannot know whether the visitor is signed in');
  assert.equal(await (await fetch(`${origin}/about`)).text(), aboutHtml, 'Two visitors receive identical HTML');
  const aboutAr = await fetch(`${origin}/about`, { headers: { cookie: 'almina_lang=ar' } });
  const aboutArHtml = await aboutAr.text();
  assert.ok(aboutArHtml.includes('lang="ar"') && aboutArHtml.includes('dir="rtl"'), 'The language cookie selects the Arabic twin');
  assert.notEqual(aboutArHtml, aboutHtml);
  // A cart or session cookie must not change a shared page; only the language cookie selects a variant.
  assert.equal(await (await fetch(`${origin}/about`, { headers: { cookie: 'almina_cart=x; __Host-almina_customer=y' } })).text(), aboutHtml);
  // A query string does not change the page: the same shared twin answers, and the proxy still marks duplicate-query URLs noindex.
  const aboutQuery = await fetch(`${origin}/about?utm_source=x`);
  assert.equal(aboutQuery.status, 200);
  assert.equal(await aboutQuery.text(), aboutHtml);
  // Session hint: a guest gets no cookie; a stale hint (cookie says signed in, no session) is cleared; neither reaches the API.
  const guestRead = await fetch(`${origin}/api/customer/me`);
  assert.equal(guestRead.status, 401); assert.equal(guestRead.headers.get('set-cookie'), null);
  const staleHint = await fetch(`${origin}/api/customer/me`, { headers: { cookie: 'almina_cs=1' } });
  assert.equal(staleHint.status, 401); assert.match(staleHint.headers.get('set-cookie') ?? '', /^almina_cs=;/);
  // Phase 3: each further cacheable page, in both languages, with the same guarantees as /about.
  for (const [path, text] of [['/', 'Your everyday essentials'], ['/privacy', 'Privacy policy'], ['/terms', 'Terms of service'], ['/returns', 'Returns and refunds'], ['/shipping', 'Delivery and shipping'], ['/brands', 'brands'], ['/categories', 'Skin Care'], ['/products/daily-care--PD0001', 'Daily care product description.']]) {
    for (const [cookie, lang] of [['', 'en'], ['almina_lang=ar', 'ar']]) {
      const first = await fetch(`${origin}${path}`, { headers: cookie ? { cookie } : {} });
      assert.equal(first.status, 200, `${path} ${lang}`);
      const policy = first.headers.get('content-security-policy');
      assert.equal(policy.split(';').find(part => part.trim().startsWith('script-src')).trim(), "script-src 'self' 'unsafe-inline'", `${path} shared script policy`);
      assert.ok(!/nonce-/.test(policy), `${path} carries no nonce in its policy`);
      assert.ok(!first.headers.get('cache-control')?.includes('no-store') && /s-maxage=\d+/.test(first.headers.get('cache-control') ?? ''), `${path} shared-cache lifetime`);
      assert.equal(first.headers.get('set-cookie'), null, `${path} sets no cookie`);
      const html = await first.text();
      // The home page's copy is translated; the others are English in both languages.
      if (path !== '/' || lang === 'en') assert.ok(html.toLowerCase().includes(text.toLowerCase()), `${path} ${lang} content`);
      assert.ok(html.includes(`lang="${lang}"`), `${path} language`);
      assert.ok(!/nonce="/.test(html) && !html.includes('data-customer-session'), `${path} HTML is the same for every visitor`);
      const headers = { ...(cookie ? { cookie } : {}) };
      assert.equal(await (await fetch(`${origin}${path}`, { headers: { ...headers, cookie: [cookie, 'almina_cart=x; __Host-almina_customer=y'].filter(Boolean).join('; ') } })).text(), html, `${path} ignores cart and session cookies`);
      assert.equal(await (await fetch(`${origin}${path}?utm_source=x`, { headers })).text(), html, `${path} shares one entry across tracking parameters`);
    }
  }
  // A content query key sends the request to the per-request page, with the strict nonce policy and no shared caching.
  const grouped = await fetch(`${origin}/categories?group=aaaaaaaaaaaaaaaaaaaaaaaa`);
  assert.equal(grouped.status, 200);
  assert.match(grouped.headers.get('content-security-policy'), /script-src[^;]*'nonce-[^']+'/, '?group= keeps the nonce policy');
  assert.equal(grouped.headers.get('cache-control'), 'private, no-store');
  assert.ok(/nonce="/.test(await grouped.text()), '?group= renders per request');
  // Phase 3b: a known category address is served from its twin; a listing key, an unknown address or a spoofed header is not.
  const knownCategory = '/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa';
  for (const [cookie, lang] of [['', 'en'], ['almina_lang=ar', 'ar']]) {
    const headers = cookie ? { cookie } : {};
    const shared = await fetch(`${origin}${knownCategory}`, { headers });
    assert.equal(shared.status, 200, `${knownCategory} ${lang}`);
    assert.equal(shared.headers.get('content-security-policy').split(';').find(part => part.trim().startsWith('script-src')).trim(), "script-src 'self' 'unsafe-inline'");
    assert.ok(/s-maxage=\d+/.test(shared.headers.get('cache-control') ?? '') && !shared.headers.get('cache-control').includes('no-store'));
    assert.equal(shared.headers.get('set-cookie'), null);
    const html = await shared.text();
    assert.ok(html.includes('Daily Care') && html.includes(`lang="${lang}"`) && !/nonce="/.test(html), 'category listing is shared HTML');
    assert.equal(await (await fetch(`${origin}${knownCategory}?utm_source=x`, { headers: { ...headers, cookie: [cookie, 'almina_cart=x'].filter(Boolean).join('; ') } })).text(), html);
  }
  const preview = await fetch(`${origin}/?preview=layout`);
  assert.match(preview.headers.get('content-security-policy'), /'nonce-/, '?preview=layout never uses the shared page');
  assert.equal(preview.headers.get('cache-control'), 'private, no-store');
  for (const query of ['?sort=name', '?page=2', '?q=daily', '?inStock=true']) {
    const perRequest = await fetch(`${origin}${knownCategory}${query}`);
    assert.equal(perRequest.status, 200, query);
    assert.match(perRequest.headers.get('content-security-policy'), /script-src[^;]*'nonce-[^']+'/, `${query} keeps the nonce policy`);
    assert.equal(perRequest.headers.get('cache-control'), 'private, no-store', query);
  }
  // Phase 4b: only a product's canonical address is served from a twin; a renamed address redirects and an unknown one is not found, per request.
  for (const path of ['/categories/nothing--bbbbbbbbbbbbbbbbbbbbbbbb', '/categories/nothing', '/brands/not-a-known-brand', '/products/old-name--PD0001', '/products/missing--PD9999', '/products/missing']) {
    // A caller-supplied marker header must not move an unknown address onto a twin.
    for (const headers of [{}, { 'x-almina-edge': '1' }]) {
      const response = await fetch(`${origin}${path}`, { headers, redirect: 'manual' });
      assert.ok(response.headers.get('cache-control') === 'private, no-store' && !/s-maxage/.test(response.headers.get('cache-control')), `${path} stays per request`);
      assert.match(response.headers.get('content-security-policy'), /'nonce-/, `${path} keeps the nonce policy`);
    }
  }
  // The internal twin is not an address.
  for (const path of ['/edge/en/about', '/edge/ar/about', '/edge/fr/about', '/edge', '/edge/en/brands', '/edge/en/categories', '/edge/ar/privacy', '/edge/en/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa', '/edge/en/brands/cerave', '/edge/en/products/daily-care--PD0001', '/edge/ar/products/daily-care--PD0001', '/edge/en', '/edge/ar']) assert.equal((await fetch(`${origin}${path}`)).status, 404, path);
  assert.ok(!strictOther.find(part => part.startsWith('script-src')).includes("'unsafe-inline'"));
  const literalQuery = new URLSearchParams({ q: 'Daily[', literal: 'true' });
  const literalSearch = await fetch(`${origin}/search?${literalQuery}`);
  assert.equal(literalSearch.status, 200);
  // The empty result is the shared ProductGrid state (search results stream after the shell).
  assert.ok(/<h2[^>]*>No products found\.<\/h2>/.test(await literalSearch.text()),
    "Literal search containing a bracket should render the empty-result heading");
  // Fixed public files skip the proxy and stay in the browser for a day; service workers are always revalidated.
  for (const path of ['/logo.png', '/favicon.ico', '/currency/dirham.svg', '/manifest.json', '/android-chrome-192x192.png', '/maskable-192x192.png', '/favicon-16x16.png', '/admin/manifest.webmanifest', '/design/campaigns/family-en.webp']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=86400, stale-while-revalidate=604800', path);
    assert.equal(response.headers.get('content-security-policy'), null, path);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
    await response.arrayBuffer();
  }
  for (const path of ['/service-worker.js', '/admin/worker.js']) assert.ok(!(await fetch(`${origin}${path}`)).headers.get('cache-control').includes('max-age=86400'), path);
  // Without the proxy, a product image request that is not an approved variant is still refused by its handler.
  for (const [path, method, status] of [['/media/w641/v1/photo.webp', 'GET', 404], ['/media/w640/v1/photo.webp?x=1', 'GET', 404], ['/media/w640/v1/photo.webp', 'POST', 405]]) {
    assert.equal((await fetch(`${origin}${path}`, { method })).status, status, `${method} ${path}`);
  }
  const quiet = requests.length;
  for (const path of ['/wp-login.php', '/.env', '/wp-admin/setup-config.php']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 404, path); assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8', path); await response.arrayBuffer();
  }
  assert.equal(requests.length, quiet, 'A scanner path must not reach the catalog API');
  const before = requests.length;
  const crawler = { 'user-agent': 'meta-externalagent/1.1' };
  assert.equal((await fetch(`${origin}/products/daily-care--PD0001`, { headers: crawler })).status, 403);
  assert.equal(requests.length, before, 'A refused crawler must not reach the catalog API');
  assert.equal((await fetch(`${origin}/robots.txt`, { headers: crawler })).status, 200);
  assert.equal((await fetch(`${origin}/products/daily-care--PD0001`, { headers: { 'user-agent': 'facebookexternalhit/1.1' } })).status, 200);
  for (const path of ['/missing', '/products/missing', '/categories/missing', '/categories/gone--cccccccccccccccccccccccc', '/productdetails/PD9999', '/_next/mcp', '/api/orders']) {
    assert.equal((await fetch(`${origin}${path}`)).status, 404, path);
  }
  // An old bare-ID address for a category that no longer exists goes to the category list, temporarily.
  const gone = await fetch(`${origin}/categories/cccccccccccccccccccccccc?utm_source=shared`, { redirect: 'manual' });
  assert.equal(gone.status, 307);
  const list = new URL(gone.headers.get('location'), origin);
  assert.equal(list.pathname + list.search, '/categories?utm_source=shared');
  // Verify targets before testing permanent redirects against the same synthetic catalog.
  for (const [oldPath, target] of [['/productdetails/PD0001?utm_source=shared', '/products/daily-care--PD0001?utm_source=shared'], ['/products/old-name--PD0001?utm_source=shared', '/products/daily-care--PD0001?utm_source=shared'], ['/categories/aaaaaaaaaaaaaaaaaaaaaaaa?utm_source=shared&utm_source=repeat', '/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa?utm_source=shared&utm_source=repeat']]) {
    const response = await fetch(`${origin}${oldPath}`, { redirect: 'manual' });
    assert.equal(response.status, 308, oldPath);
    const location = new URL(response.headers.get('location'), origin);
    assert.equal(location.pathname + location.search, target);
    assert.equal((await fetch(location)).status, 200);
  }
  await fetch(`http://127.0.0.1:${fixture.address().port}/__fixture/failure`);
  const failedRedirect = await fetch(`${origin}/productdetails/PD0001`, { redirect: 'manual' });
  assert.equal(failedRedirect.status, 503); assert.equal(failedRedirect.headers.get('location'), null);
  assert.ok(requests.every(request => request.method === 'GET'), 'Storefront must never write to fixture API');
  console.log('Compiled storefront smoke passed: nine routes, server HTML, literal search, real 404s, gated 307/308s with shared query parameters, outage handling, no API writes and no production MCP.');
} finally {
  if (web && web.exitCode === null) { web.kill('SIGTERM'); await Promise.race([once(web, 'exit'), delay(5000)]); if (web.exitCode === null && web.signalCode === null) web.kill('SIGKILL'); }
  fixture.closeAllConnections(); await new Promise(resolve => fixture.close(resolve));
}
