import assert from 'node:assert/strict';
import test from 'node:test';
import { cachedPublicPaths, isCachedPublicPath, isPublicCacheInternalPath, publicCacheEnabled, publicCacheRewrites } from '../apps/web/src/lib/public-cache';
import { sessionHintCookie, sessionHintOptions } from '../apps/web/src/lib/account/session-hint-cookie';

test('the cache is off unless PUBLIC_PAGE_CACHE is exactly 1', () => {
  for (const value of [undefined, '', '0', 'true', 'yes']) {
    assert.equal(publicCacheEnabled({ PUBLIC_PAGE_CACHE: value }), false);
    assert.deepEqual(publicCacheRewrites({ PUBLIC_PAGE_CACHE: value }), []);
    assert.equal(isCachedPublicPath({ PUBLIC_PAGE_CACHE: value }, 'GET', '/about'), false);
  }
  assert.equal(publicCacheEnabled({ PUBLIC_PAGE_CACHE: '1' }), true);
});
test('rewrites choose the variant from the language cookie only, Arabic first', () => {
  const rewrites = publicCacheRewrites({ PUBLIC_PAGE_CACHE: '1' });
  assert.equal(rewrites.length, cachedPublicPaths.length * 2);
  assert.deepEqual(rewrites[0], { source: '/about', has: [{ type: 'cookie', key: 'almina_lang', value: 'ar' }], destination: '/edge/ar/about' });
  assert.deepEqual(rewrites[1], { source: '/about', destination: '/edge/en/about' });
  assert.ok(rewrites.every(rewrite => !('has' in rewrite) || rewrite.has.every(condition => condition.key === 'almina_lang')));
});
test('only GET and HEAD of listed paths are cacheable; private areas never are', () => {
  const env = { PUBLIC_PAGE_CACHE: '1' };
  assert.equal(isCachedPublicPath(env, 'GET', '/about'), true);
  assert.equal(isCachedPublicPath(env, 'HEAD', '/about'), true);
  assert.equal(isCachedPublicPath(env, 'POST', '/about'), false);
  for (const path of ['/cart', '/checkout', '/account', '/search', '/wholesale', '/admin', '/api/customer/me', '/edge/en/about']) assert.equal(isCachedPublicPath(env, 'GET', path), false, path);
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
