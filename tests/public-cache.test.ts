import assert from 'node:assert/strict';
import test from 'node:test';
import { cachedPublicPaths, cachedPublicRoutes, cachedRouteFor, isCachedPublicRequest, knownHeader, isPublicCacheInternalPath, publicCacheEnabled, publicCacheRewrites } from '../apps/web/src/lib/public-cache';
import { knownFrom, knownPublicPaths, resetKnownPublicPaths, knownProductPaths, resetKnownProductPaths, productPathsFrom } from '../apps/web/src/lib/public-cache-known';
import { catalogMutationTags } from '../apps/web/src/lib/admin/gateway-policy';
import { catalogContentTags } from '../apps/web/src/lib/catalog/cache-policy';
import { scriptPolicy } from '../apps/web/src/lib/security/script-policy';
import { sessionHintCookie, sessionHintOptions } from '../apps/web/src/lib/account/session-hint-cookie';

const on = { PUBLIC_PAGE_CACHE: '1' };
const known = { categories: new Set(['/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa']), brands: new Set(['/brands/cerave']), products: new Set(['/products/daily-care-cream--pr-0001']) };
const request = (env: Record<string, string | undefined>, method: string, path: string, query = '', withKnown = known) => isCachedPublicRequest(env, method, path, new URLSearchParams(query), withKnown);
test('the cache is off unless PUBLIC_PAGE_CACHE is exactly 1', () => {
  for (const value of [undefined, '', '0', 'true', 'yes']) {
    assert.equal(publicCacheEnabled({ PUBLIC_PAGE_CACHE: value }), false);
    assert.deepEqual(publicCacheRewrites({ PUBLIC_PAGE_CACHE: value }), []);
    assert.equal(request({ PUBLIC_PAGE_CACHE: value }, 'GET', '/about'), false);
  }
  assert.equal(publicCacheEnabled(on), true);
});
test('shared catalogue reads switched off (CATALOG_CACHE_SECONDS=0) turn the page cache off, since a twin cannot read uncached data', () => {
  const off = { PUBLIC_PAGE_CACHE: '1', CATALOG_CACHE_SECONDS: '0' };
  assert.equal(publicCacheEnabled(off), false);
  assert.deepEqual(publicCacheRewrites(off), []);
  assert.equal(request(off, 'GET', '/brands'), false);
  assert.equal(publicCacheEnabled({ PUBLIC_PAGE_CACHE: '1', CATALOG_CACHE_SECONDS: '120' }), true);
});
test('rewrites choose the variant from the language cookie only, Arabic first', () => {
  const rewrites = publicCacheRewrites(on);
  assert.equal(rewrites.length, cachedPublicRoutes.length * 2);
  const about = rewrites.filter(rewrite => rewrite.source === '/about');
  assert.deepEqual(about[0], { source: '/about', has: [{ type: 'cookie', key: 'almina_lang', value: 'ar' }], destination: '/edge/ar/about' });
  assert.deepEqual(about[1], { source: '/about', destination: '/edge/en/about' });
  const home = rewrites.filter(rewrite => rewrite.source === '/');
  assert.deepEqual(home.map(rewrite => rewrite.destination), ['/edge/ar', '/edge/en'], 'the home twin is the language folder itself');
  assert.ok(home.every(rewrite => JSON.stringify(rewrite.missing) === JSON.stringify([{ type: 'query', key: 'preview' }])), '?preview= (the admin draft) never uses the twin');
  assert.ok(rewrites.every(rewrite => !('has' in rewrite) || rewrite.has.filter(condition => condition.type === 'cookie').every(condition => condition.key === 'almina_lang')), 'the only cookie that selects a variant is the language');
});
test('the rewrite and the proxy agree: a content query key keeps the request on the per-request page, tracking keys do not', () => {
  const route = cachedPublicRoutes.find(item => item.path === '/categories')!;
  assert.deepEqual(route.contentQueryKeys, ['group']);
  const rewrites = publicCacheRewrites(on).filter(rewrite => rewrite.source === '/categories');
  assert.equal(rewrites.length, 2);
  // Every rewrite for the path only applies while the key is missing.
  assert.ok(rewrites.every(rewrite => 'missing' in rewrite && JSON.stringify(rewrite.missing) === JSON.stringify([{ type: 'query', key: 'group' }])));
  assert.equal(request(on, 'GET', '/categories'), true);
  assert.equal(request(on, 'GET', '/categories', 'utm_source=x&fbclid=y'), true);
  assert.equal(request(on, 'GET', '/categories', 'group=abc'), false);
  assert.equal(request(on, 'GET', '/categories', 'utm_source=x&group=abc'), false);
  // Pages without content keys have no `missing` condition at all.
  assert.ok(publicCacheRewrites(on).filter(rewrite => rewrite.source === '/about').every(rewrite => !('missing' in rewrite)));
});
test('only GET and HEAD of listed paths are cacheable; private areas never are', () => {
  assert.equal(request(on, 'GET', '/about'), true);
  assert.equal(request(on, 'HEAD', '/about'), true);
  assert.equal(request(on, 'POST', '/about'), false);
  for (const path of ['/', '/privacy', '/terms', '/returns', '/shipping', '/brands', '/categories']) assert.equal(request(on, 'GET', path), true, path);
  assert.equal(request(on, 'GET', '/', 'preview=layout'), false);
  assert.equal(request(on, 'GET', '/', 'utm_source=x'), true);
  // Pages not on the list, and addresses the catalogue does not have, are never cached.
  for (const path of ['/products', '/offers', '/search', '/categories/skin-care', '/categories/other--bbbbbbbbbbbbbbbbbbbbbbbb', '/brands/unknown', '/products/x', '/categories/a/b']) assert.equal(request(on, 'GET', path), false, path);
  for (const path of ['/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa', '/brands/cerave']) assert.equal(request(on, 'GET', path), true, path);
  for (const path of ['/cart', '/checkout', '/account', '/search', '/wholesale', '/admin', '/api/customer/me', '/edge/en/about']) assert.equal(request(on, 'GET', path), false, path);
  assert.ok(cachedPublicPaths.every(path => !/^\/(cart|checkout|account|search|wholesale|admin|api)(\/|$)/.test(path)));
});
test('the internal prefix is recognised so the proxy can refuse it', () => {
  for (const path of ['/edge', '/edge/en/about', '/edge/ar/about']) assert.equal(isPublicCacheInternalPath(path), true);
  for (const path of ['/about', '/edgewise', '/ar/about']) assert.equal(isPublicCacheInternalPath(path), false);
});
test('the session hint cookie is readable by scripts but never the credential', () => {
  assert.equal(sessionHintCookie, 'almina_cs');
  assert.equal(sessionHintOptions(false).httpOnly, false);
  assert.equal(sessionHintOptions(false).secure, true);
  assert.equal(sessionHintOptions(true).secure, false);
});

// Every cached page carries these fetch tags (the shell's menu and popup feed, plus each page's own reads; verified from the built
// pages' x-next-cache-tags). A staff change that moves price, stock, categories or published content must purge at least one of them.
const cachedPageTags: string[] = [catalogContentTags.categories, catalogContentTags.products, catalogContentTags.growth];
test('every staff change that can alter a cached page purges a tag those pages carry', () => {
  const changes: [string, string][] = [
    ['PUT', 'products/' + 'a'.repeat(24)], ['POST', 'products/visibility'], ['POST', 'products/publish/' + 'a'.repeat(24)], ['PUT', 'products/live/' + 'a'.repeat(24)], ['POST', 'batch'],
    ['PUT', 'category/' + 'a'.repeat(24)], ['POST', 'category/disable/' + 'a'.repeat(24)], ['POST', 'taxonomy/anything'], ['POST', 'media/artwork/commit'],
    ['POST', 'orders/cancel/' + 'a'.repeat(24)], ['PUT', 'orders/edit/' + 'a'.repeat(24)], ['POST', 'catalog-import/commit'],
  ];
  for (const [method, path] of changes) assert.ok(catalogMutationTags(method, path).some(tag => cachedPageTags.includes(tag)), `${method} ${path}`);
  // Reads never purge.
  assert.deepEqual(catalogMutationTags('GET', 'products'), []);
});

test('listing keys and unknown addresses keep category and brand addresses on the per-request page', () => {
  const path = '/categories/skin-care--aaaaaaaaaaaaaaaaaaaaaaaa';
  assert.equal(request(on, 'GET', path), true);
  assert.equal(request(on, 'GET', path, 'utm_source=x'), true);
  for (const key of ['page', 'q', 'brand', 'literal', 'category', 'inStock', 'minPrice', 'maxPrice', 'sort', 'form', 'size', 'audience', 'bodyArea', 'concern', 'feature']) assert.equal(request(on, 'GET', path, `${key}=1`), false, key);
  // No answer from the catalogue (null) means nothing is served from a twin; the check never guesses.
  assert.equal(isCachedPublicRequest(on, 'GET', path, new URLSearchParams(), null), false);
  const rewrites = publicCacheRewrites(on).filter(rewrite => rewrite.source === '/categories/:slug');
  assert.equal(rewrites.length, 2);
  assert.ok(rewrites.every(rewrite => (rewrite.has ?? []).some(condition => condition.type === 'header' && condition.key === knownHeader && condition.value === '1')), 'family rewrites require the proxy header');
  assert.ok(rewrites.every(rewrite => rewrite.missing!.length === 15));
  assert.ok(publicCacheRewrites(on).filter(rewrite => !rewrite.source.includes(':slug')).every(rewrite => !('has' in rewrite) || rewrite.has.every(condition => condition.type === 'cookie')));
});
test('known addresses are derived from the catalogue, and an unreachable API never blocks or guesses', async () => {
  const id = 'a'.repeat(24);
  const value = knownFrom([{ _id: id, name: 'Skin Care', disabled: false }, { _id: 'b'.repeat(24), name: 'Hidden', disabled: true }], null, { data: ['CeraVe', 'Dolce & Gabbana', ''] });
  assert.ok(value.categories.has(`/categories/skin-care--${id}`));
  assert.ok(![...value.categories].some(path => path.includes('hidden')));
  assert.deepEqual([...value.brands].sort(), ['/brands/cerave', '/brands/dolce-gabbana']);
  resetKnownPublicPaths();
  const source = { api: 'http://127.0.0.1:1', legacy: 'http://127.0.0.1:1' };
  let calls = 0;
  const failing = (async () => { calls++; throw new Error('down'); }) as unknown as typeof fetch;
  assert.equal(await knownPublicPaths(source, failing, 1000), null);
  const first = calls;
  assert.equal(await knownPublicPaths(source, failing, 2000), null, 'a failure is remembered briefly, not retried on every request');
  assert.equal(calls, first);
  const ok = (async (url: URL) => new Response(JSON.stringify(String(url).includes('brands') ? { data: ['CeraVe'] } : []), { status: 200 })) as unknown as typeof fetch;
  assert.deepEqual([...(await knownPublicPaths(source, ok, 100_000))!.brands], ['/brands/cerave']);
  assert.deepEqual([...(await knownPublicPaths(source, failing, 100_000 + 61_000))!.brands], ['/brands/cerave'], 'the last good answer is kept while the API is down');
  assert.equal(await knownPublicPaths(source, failing, 100_000 + 1_000_000), null, 'but not forever');
  resetKnownPublicPaths();
});

test('the shared script policy names the hosts its scripts come from; the per-request policy is unchanged', () => {
  assert.equal(scriptPolicy(null, false), "script-src 'self' 'unsafe-inline'");
  assert.equal(scriptPolicy('abc', false, ['https://www.googletagmanager.com']), "script-src 'self' 'nonce-abc' 'strict-dynamic'", 'hosts never apply to a nonce policy');
  assert.equal(scriptPolicy('abc', true), "script-src 'self' 'nonce-abc' 'strict-dynamic' 'unsafe-eval'");
  assert.equal(scriptPolicy(null, false, ['https://www.googletagmanager.com', 'https://www.gstatic.com']), "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.gstatic.com");
  assert.ok(!/strict-dynamic|nonce-/.test(scriptPolicy(null, true, ['https://x.example'])), 'a shared policy has neither, or browsers would ignore unsafe-inline');
});

test('a purge the API signs is accepted for products and categories only, and a bad, stale or unconfigured signature never purges', async () => {
  const { purgeStorefront } = await import('../apps/api/src/modules/catalog/storefront-purge');
  const { authorizeCatalogRevalidation, RevalidationRejected } = await import('../apps/web/src/lib/catalog/revalidation');
  const secret = 'a'.repeat(40), environment = { WEB_ORIGIN: 'https://web.example.test', API_ORIGIN: 'https://api.example.test' };
  const noIdentity = (async () => { throw new Error('a signed purge needs no staff session'); }) as unknown as typeof fetch;
  // The API's request, fed straight to the storefront's check.
  const sent = async (kind: 'products' | 'categories', now = Date.now(), key = secret) => {
    let captured: Request | undefined;
    await purgeStorefront(kind, { CATALOG_PURGE_SECRET: key, WEB_ORIGIN: environment.WEB_ORIGIN }, (async (url: URL, init: RequestInit) => { captured = new Request(url, init); return new Response(null, { status: 200 }); }) as unknown as typeof fetch, now);
    return captured!;
  };
  assert.equal(await authorizeCatalogRevalidation(await sent('products'), environment, noIdentity, secret), 'catalog:products');
  assert.equal(await authorizeCatalogRevalidation(await sent('categories'), environment, noIdentity, secret), 'catalog:categories');
  const refused = async (request: Request, key: string = secret) => assert.rejects(authorizeCatalogRevalidation(request, environment, noIdentity, key), RevalidationRejected);
  await refused(await sent('products', Date.now() - 6 * 60_000));
  await refused(await sent('products', Date.now(), 'b'.repeat(40)));
  await refused(await sent('products'), '');
  await refused(await sent('products'), 'short');
  // Growth and banners are never purgeable by signature, and a tampered body breaks the signature.
  const good = await sent('products');
  const timestamp = good.headers.get('x-almina-purge-timestamp')!, signature = good.headers.get('x-almina-purge-signature')!;
  const forged = (body: string) => new Request('https://web.example.test/api/catalog/revalidate', { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-almina-purge-timestamp': timestamp, 'x-almina-purge-signature': signature } });
  await refused(forged('{"kind":"growth"}'));
  // Without the secret configured the API sends nothing at all.
  let calls = 0;
  assert.equal(await purgeStorefront('products', { WEB_ORIGIN: environment.WEB_ORIGIN }, (async () => { calls++; return new Response(); }) as unknown as typeof fetch), false);
  assert.equal(calls, 0);
});

test('every web route that takes stock purges the products tag', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['../apps/web/src/lib/server/checkout.ts', '../apps/web/src/app/api/wholesale/[...path]/route.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /revalidateTag\(catalogContentTags\.products/, `${file} refreshes cached product pages after stock changes`);
  }
});

test('product addresses: every sitemap path is exactly the page address, paged, bounded and never blocking', async () => {
  const { productHref } = await import('../apps/web/src/lib/catalog/model');
  // The set holds what the page itself would call canonical, so a listed address never needs a redirect.
  for (const [name, id] of [['Daily Care Cream 50 ml', 'PR-0001'], ['Crème Brûlée Vitamin C+', 'PR-0002'], ['   ', 'PR-0003'], ['Aqua Gel (Pack/2)', 'PR-0004']] as const) {
    const { paths } = productPathsFrom({ data: { items: [{ id: 'a'.repeat(24), name, productId: id }], nextCursor: null } });
    assert.deepEqual(paths, [productHref({ name, product_id: id } as never)]);
  }
  assert.deepEqual(productPathsFrom({ data: { items: [{ name: 'No id' }, null, 3], nextCursor: 5 } }), { paths: [], next: null });
  resetKnownProductPaths();
  const calls: string[] = [];
  const pages: Record<string, unknown> = {
    '': { data: { items: [{ id: 'a'.repeat(24), name: 'Daily Care Cream', productId: 'PR-0001' }], nextCursor: 'p2' } },
    p2: { data: { items: [{ id: 'b'.repeat(24), name: 'Aqua Gel', productId: 'PR-0004' }], nextCursor: null } },
  };
  let failing = false;
  const fetcher = (async (url: URL) => { calls.push(String(url.searchParams.get('cursor') ?? '')); if (failing) return new Response('{}', { status: 503 }); return Response.json(pages[url.searchParams.get('cursor') ?? '']); }) as unknown as typeof fetch;
  const first = await knownProductPaths('https://api.example.test', fetcher, 1_000_000);
  assert.deepEqual([...first!.products].sort(), ['/products/aqua-gel--PR-0004', '/products/daily-care-cream--PR-0001']);
  assert.deepEqual(calls, ['', 'p2']);
  // Fresh for ten minutes: no further reads.
  await knownProductPaths('https://api.example.test', fetcher, 1_000_000 + 599_000);
  assert.equal(calls.length, 2);
  // After that a request never waits for a refresh: it gets the old set at once and the refresh runs on its own.
  failing = true;
  const background: Promise<unknown>[] = [];
  const stale = await knownProductPaths('https://api.example.test', fetcher, 1_000_000 + 700_000, work => background.push(work));
  assert.equal(stale!.products.size, 2); assert.equal(background.length, 1, 'the refresh was handed to the background');
  await Promise.all(background);
  const before = calls.length;
  await knownProductPaths('https://api.example.test', fetcher, 1_000_000 + 705_000, work => background.push(work));
  assert.equal(calls.length, before, 'a recent failure is not retried at once');
  assert.equal(await knownProductPaths('https://api.example.test', fetcher, 1_000_000 + 4_000_000), null, 'beyond an hour the old set is not trusted');
  // Routing: a product address uses the twin only when listed, and only through the gated rewrite.
  const enabled = { PUBLIC_PAGE_CACHE: '1' };
  assert.ok(cachedRouteFor(enabled, 'GET', '/products/daily-care-cream--pr-0001', new URLSearchParams('utm_source=x'), known as never));
  assert.equal(cachedRouteFor(enabled, 'GET', '/products/other--pr-9', new URLSearchParams(), known as never), null);
  assert.equal(cachedRouteFor(enabled, 'GET', '/products/daily-care-cream--pr-0001/extra', new URLSearchParams(), known as never), null);
  assert.equal(cachedRouteFor(enabled, 'POST', '/products/daily-care-cream--pr-0001', new URLSearchParams(), known as never), null);
});

test('the retry for a degraded search is something a cached page is allowed to ask for', async () => {
  const { retryReadPolicy, windowedReadPolicy } = await import('../apps/web/src/lib/catalog/cache-policy');
  const retry = retryReadPolicy('catalog:products', 5);
  // `no-store` or revalidate 0 here fails the whole page render with a 500.
  assert.equal(retry.cache, 'force-cache'); assert.ok(retry.next.revalidate > 0);
  assert.notDeepEqual(retry.headers, windowedReadPolicy('catalog:products', 300, 5).headers);
});
