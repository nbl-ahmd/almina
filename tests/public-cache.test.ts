import assert from 'node:assert/strict';
import test from 'node:test';
import { cachedPublicPaths, cachedPublicRoutes, isCachedPublicRequest, isPublicCacheInternalPath, publicCacheEnabled, publicCacheRewrites } from '../apps/web/src/lib/public-cache';
import { catalogMutationTags } from '../apps/web/src/lib/admin/gateway-policy';
import { catalogContentTags } from '../apps/web/src/lib/catalog/cache-policy';
import { sessionHintCookie, sessionHintOptions } from '../apps/web/src/lib/account/session-hint-cookie';

const on = { PUBLIC_PAGE_CACHE: '1' };
const request = (env: Record<string, string | undefined>, method: string, path: string, query = '') => isCachedPublicRequest(env, method, path, new URLSearchParams(query));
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
  assert.deepEqual(rewrites[0], { source: '/about', has: [{ type: 'cookie', key: 'almina_lang', value: 'ar' }], destination: '/edge/ar/about' });
  assert.deepEqual(rewrites[1], { source: '/about', destination: '/edge/en/about' });
  assert.ok(rewrites.every(rewrite => !('has' in rewrite) || rewrite.has.every(condition => condition.key === 'almina_lang')));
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
  for (const path of ['/privacy', '/terms', '/returns', '/shipping', '/brands', '/categories']) assert.equal(request(on, 'GET', path), true, path);
  // Pages whose output depends on the query or on a slug are not cached in this phase.
  for (const path of ['/products', '/offers', '/search', '/categories/skin-care', '/brands/cerave', '/', '/products/x']) assert.equal(request(on, 'GET', path), false, path);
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
    ['PUT', 'products/' + 'a'.repeat(24)], ['POST', 'products/visibility'], ['POST', 'products/publish/' + 'a'.repeat(24)], ['POST', 'batch'],
    ['PUT', 'category/' + 'a'.repeat(24)], ['POST', 'category/disable/' + 'a'.repeat(24)], ['POST', 'taxonomy/anything'], ['POST', 'media/artwork/commit'],
    ['POST', 'orders/cancel/' + 'a'.repeat(24)], ['PUT', 'orders/edit/' + 'a'.repeat(24)], ['POST', 'catalog-import/commit'],
  ];
  for (const [method, path] of changes) assert.ok(catalogMutationTags(method, path).some(tag => cachedPageTags.includes(tag)), `${method} ${path}`);
  // Reads never purge.
  assert.deepEqual(catalogMutationTags('GET', 'products'), []);
});
