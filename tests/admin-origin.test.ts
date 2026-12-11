import { longAdminPath, shortAdminPath } from '../apps/web/src/lib/admin/paths';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigurationError, readWebEnvironment } from '@almina/config/env';
import { adminRoute, fromStaffOrigin, isAdminHost, shopDestination, usesShortPaths, type AdminHostMode } from '../apps/web/src/lib/security/admin-origin';

const shop = 'https://shop.example.invalid', admin = 'https://admin.shop.example.invalid';
const production = { APP_ENV: 'production', NODE_ENV: 'production', WEB_ORIGIN: shop, API_ORIGIN: 'https://api.example.invalid' };
const asking = (origin?: string) => new Request(shop + '/api/admin/x', { method: 'POST', ...(origin ? { headers: { origin } } : {}) });

test('the admin address is the shop address until one is configured, and must be a secure origin', () => {
  assert.equal(readWebEnvironment(production).ADMIN_ORIGIN, shop);
  assert.equal(readWebEnvironment({ ...production, ADMIN_ORIGIN: '' }).ADMIN_ORIGIN, shop);
  assert.equal(readWebEnvironment({ ...production, ADMIN_ORIGIN: admin + '/' }).ADMIN_ORIGIN, admin);
  for (const wrong of ['http://admin.shop.example.invalid', admin + '/admin'])
    assert.throws(() => readWebEnvironment({ ...production, ADMIN_ORIGIN: wrong }), ConfigurationError, wrong);
});

test('staff requests are accepted from the shop and admin addresses only', () => {
  const env = { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin };
  assert.equal(fromStaffOrigin(asking(shop), env), true);
  assert.equal(fromStaffOrigin(asking(admin), env), true);
  for (const other of [undefined, 'null', 'https://evil.example', admin + '.evil.example', 'http://admin.shop.example.invalid'])
    assert.equal(fromStaffOrigin(asking(other), env), false, String(other));
  assert.equal(fromStaffOrigin(asking(admin), { WEB_ORIGIN: shop, ADMIN_ORIGIN: shop }), false);
});

test('only a separate admin host is kept out of search results', () => {
  const env = { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin };
  assert.equal(isAdminHost('admin.shop.example.invalid', env), true);
  assert.equal(isAdminHost('shop.example.invalid', env), false);
  assert.equal(isAdminHost(null, env), false);
  assert.equal(isAdminHost('shop.example.invalid', { WEB_ORIGIN: shop, ADMIN_ORIGIN: shop }), false);
});

test('the move cannot be switched on without a second address', () => {
  for (const stage of ['short', 'moved', 'closed']) assert.throws(() => readWebEnvironment({ ...production, ADMIN_HOST_MODE: stage }), ConfigurationError, stage);
  assert.equal(readWebEnvironment(production).ADMIN_HOST_MODE, 'shared');
  assert.equal(readWebEnvironment({ ...production, ADMIN_ORIGIN: admin, ADMIN_HOST_MODE: 'moved' }).ADMIN_HOST_MODE, 'moved');
});

test('shop pages visited on the admin address move to the shop; the admin and its requests stay', () => {
  const env = { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin };
  const visit = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    shopDestination(new Request(admin + path, { method, headers: { host: 'admin.shop.example.invalid', 'sec-fetch-dest': 'document', ...headers } }), env)?.href ?? null;
  assert.equal(visit('/'), shop + '/');
  assert.equal(visit('/wholesale?invite=abc'), shop + '/wholesale?invite=abc');
  assert.equal(visit('/administrator'), shop + '/administrator');
  for (const path of ['/?preview=layout', '/admin', '/admin/orders?status=pending', '/api/admin/auth/me', '/_next/static/x.js']) assert.equal(visit(path), null, path);
  assert.equal(visit('/logo.png', { 'sec-fetch-dest': 'image' }), null);
  assert.equal(visit('/', {}, 'POST'), null);
  assert.equal(visit('/', { host: 'shop.example.invalid' }), null);
});

test('admin addresses lose and regain the /admin prefix; files and other paths do not', () => {
  for (const [long, short] of [['/admin', '/'], ['/admin?days=7', '/?days=7'], ['/admin/orders?status=pending', '/orders?status=pending'],
    ['/admin/products/abc', '/products/abc'], ['/admin//other.example/x', '/other.example/x']]) assert.equal(shortAdminPath(long!), short, long);
  for (const same of ['/admin/worker.js', '/admin/manifest-host.webmanifest', '/api/admin/orders', '/administrator', 'https://other.example/admin']) assert.equal(shortAdminPath(same), same);
  assert.equal(longAdminPath('/'), '/admin');
  assert.equal(longAdminPath('/orders'), '/admin/orders');
  assert.equal(longAdminPath('/admin/orders'), '/admin/orders');
});

const route = (stage: AdminHostMode, url: string, headers: Record<string, string> = {}, method = 'GET') => {
  const parsed = new URL(url);
  const result = adminRoute(new Request(url, { method, headers: { host: parsed.host, ...headers } }), { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin, ADMIN_HOST_MODE: stage });
  return result.kind === 'redirect' ? result.to.href : result.kind === 'rewrite' ? 'serve ' + result.pathname : result.kind;
};
const document = { 'sec-fetch-dest': 'document' };

test('the admin host drops /admin once short addresses are on', () => {
  for (const stage of ['short', 'moved', 'closed'] as const) {
    assert.equal(route(stage, admin + '/'), 'serve /admin', stage);
    assert.equal(route(stage, admin + '/orders?status=pending'), 'serve /admin/orders', stage);
    for (const section of ['/login', '/products', '/categories', '/brands/x', '/search', '/wholesale', '/receipts/abc']) assert.equal(route(stage, admin + section, document), 'serve /admin' + section, section);
    assert.equal(route(stage, admin + '/admin/orders?status=pending'), admin + '/orders?status=pending', stage);
    assert.equal(route(stage, admin + '/admin'), admin + '/', stage);
    assert.equal(route(stage, admin + '/admindash/banner'), admin + '/banners', stage);
    assert.equal(route(stage, admin + '/?preview=layout', document), 'pass', stage);
    assert.equal(route(stage, admin + '/cart?x=1', document), shop + '/cart?x=1', stage);
    for (const file of ['/admin/worker.js', '/logo.png', '/robots.txt', '/_next/static/a.js']) assert.equal(route(stage, admin + file), 'pass', file);
    assert.equal(route(stage, admin + '/api/admin/orders'), 'pass', stage);
    for (const file of ['/sitemap.xml', '/sitemaps/products/first.xml', '/feeds/google.xml', '/og/product/1', '/llms.txt']) assert.equal(route(stage, admin + file), 'notFound', file);
  }
  const env = { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin };
  assert.equal(usesShortPaths('admin.shop.example.invalid', { ...env, ADMIN_HOST_MODE: 'short' }), true);
  assert.equal(usesShortPaths('admin.shop.example.invalid', env), false);
  assert.equal(usesShortPaths('shop.example.invalid', { ...env, ADMIN_HOST_MODE: 'moved' }), false);
});

test('the shop address keeps the admin until it is moved, then hands it over, then forgets it', () => {
  for (const path of ['/admin/orders', '/admindash/banner', '/api/admin/auth/login', '/products']) assert.equal(route('short', shop + path), 'pass', path);
  assert.equal(route('moved', shop + '/admin/orders?status=pending'), admin + '/orders?status=pending');
  assert.equal(route('moved', shop + '/admin'), admin + '/');
  assert.equal(route('moved', shop + '/admindash/banner'), admin + '/banners');
  assert.equal(route('closed', shop + '/admin/orders'), 'notFound');
  assert.equal(route('closed', shop + '/admindash/banner'), 'notFound');
  for (const stage of ['moved', 'closed'] as const) {
    for (const path of ['/api/admin/auth/login', '/api/growth/admin/coupons', '/api/wholesale/admin/types', '/api/marketing/templates']) {
      assert.equal(route(stage, shop + path, {}, 'POST'), 'notFound', path);
      assert.equal(route(stage, shop + path), 'notFound', path);
    }
    for (const path of ['/', '/products/x', '/api/growth/campaigns', '/api/wholesale/quote', '/api/customer/me', '/admin/worker.js', '/administrator']) assert.equal(route(stage, shop + path), 'pass', path);
  }
});

test('after the move the admin host serves the admin alone', () => {
  for (const stage of ['moved', 'closed'] as const) {
    for (const path of ['/api/checkout/quote', '/api/customer/email', '/api/saved-products']) assert.equal(route(stage, admin + path, {}, 'POST'), 'notFound', path);
    assert.equal(route(stage, admin + '/api/category-menu'), 'pass');
    assert.equal(route(stage, admin + '/cart'), 'notFound');
  }
  assert.equal(route('short', admin + '/api/checkout/quote', {}, 'POST'), 'pass');
});

test('no path can turn a move between the two addresses into a redirect elsewhere', () => {
  for (const [stage, url] of [['shared', admin + '//other.example/x'], ['moved', admin + '//other.example/x'], ['moved', shop + '/admin//other.example'], ['short', admin + '/admin//other.example']] as const) {
    const result = route(stage, url, document);
    assert.ok(!result.startsWith('http') || [shop, admin].includes(new URL(result).origin), `${url} -> ${result}`);
  }
});

const from = (origin: string) => new Request('https://shop.example.invalid/api/admin/x', { method: 'POST', headers: { origin } });
test('after the move staff changes are accepted from the admin address only', () => {
  const env = { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin };
  for (const stage of ['shared', 'short'] as const) assert.equal(fromStaffOrigin(from(shop), { ...env, ADMIN_HOST_MODE: stage }), true, stage);
  for (const stage of ['moved', 'closed'] as const) {
    assert.equal(fromStaffOrigin(from(shop), { ...env, ADMIN_HOST_MODE: stage }), false, stage);
    assert.equal(fromStaffOrigin(from(admin), { ...env, ADMIN_HOST_MODE: stage }), true, stage);
  }
});
