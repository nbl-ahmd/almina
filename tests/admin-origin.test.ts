import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigurationError, readWebEnvironment } from '@almina/config/env';
import { fromStaffOrigin, isAdminHost, shopDestination } from '../apps/web/src/lib/security/admin-origin';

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

test('shop pages visited on the admin address move to the shop; the admin and its requests stay', () => {
  const env = { WEB_ORIGIN: shop, ADMIN_ORIGIN: admin };
  const visit = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    shopDestination(new Request(admin + path, { method, headers: { host: 'admin.shop.example.invalid', 'sec-fetch-dest': 'document', ...headers } }), env)?.href ?? null;
  assert.equal(visit('/'), shop + '/');
  assert.equal(visit('/wholesale?invite=abc'), shop + '/wholesale?invite=abc');
  assert.equal(visit('/administrator'), shop + '/administrator');
  for (const path of ['/admin', '/admin/orders?status=pending', '/api/admin/auth/me', '/_next/static/x.js']) assert.equal(visit(path), null, path);
  assert.equal(visit('/logo.png', { 'sec-fetch-dest': 'image' }), null);
  assert.equal(visit('/', {}, 'POST'), null);
  assert.equal(visit('/', { host: 'shop.example.invalid' }), null);
});
