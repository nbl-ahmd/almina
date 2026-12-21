import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { createServer } from 'node:http';
import { createApp } from '../apps/api/src/app';
import { createLogger } from '@almina/config/logger';
import { deviceRegisterSchema, deviceHeartbeatSchema, deviceListSchema, storeAccountRouteAllowed } from '@almina/contracts';
import { accessPolicy, canAccessAdminRoute, projectAdminResponse, upstreamQuery, usesCommerceApi, type Identity } from '../apps/web/src/lib/admin/policy';
import { installDeviceRoutes } from '../apps/api/src/modules/devices/routes';
import { androidAppEnabled } from '../apps/api/src/modules/devices/repository';
import { activityRoute, quiet } from '../apps/api/src/modules/audit/activity';

const installId = '0f8fad5b-d9cb-469f-a165-70867728950e', token = 'fcm-token-' + 'x'.repeat(40) + ':APA91bSynthetic_value-1';
const permissions = { notifications: true, fullScreen: false, batteryExempt: false, channelSound: true };
const good = { installId, token, appVersion: '1.0.0', androidVersion: '17', model: 'SM-S911B', permissions };

test('device schemas are strict and reject unexpected or malformed fields', () => {
  assert.ok(deviceRegisterSchema.safeParse(good).success);
  assert.ok(deviceRegisterSchema.safeParse({ ...good, model: undefined }).success);
  for (const bad of [{ ...good, userId: 'a'.repeat(24) }, { ...good, installId: 'not-a-uuid' }, { ...good, token: 'short' }, { ...good, token: 'has space ' + 'x'.repeat(30) },
    { ...good, appVersion: '1.0' }, { ...good, androidVersion: '<script>' }, { ...good, model: '' }, { ...good, permissions: { ...permissions, extra: true } },
    { ...good, permissions: { notifications: true } }]) assert.equal(deviceRegisterSchema.safeParse(bad).success, false, JSON.stringify(bad));
  assert.ok(deviceHeartbeatSchema.safeParse({ appVersion: '1.0.1', androidVersion: '17', permissions }).success);
  assert.equal(deviceHeartbeatSchema.safeParse({ appVersion: '1.0.1', androidVersion: '17', permissions, installId }).success, false);
});

test('the device list schema cannot carry a token', () => {
  const item = { installId, userId: 'a'.repeat(24), userName: 'Shafi', kind: 'android-fcm', appVersion: '1.0.0', androidVersion: '17', model: null, permissions,
    lastSeenAt: new Date().toISOString(), createdAt: new Date().toISOString(), disabled: false };
  assert.ok(deviceListSchema.safeParse({ items: [item] }).success);
  assert.equal(deviceListSchema.safeParse({ items: [{ ...item, token }] }).success, false);
});

test('gateway rules: any staff may register and refresh, only administrators may list, nothing else exists', () => {
  assert.equal(accessPolicy('POST', 'devices'), 'staff');
  assert.equal(accessPolicy('PUT', `devices/${installId}`), 'staff');
  assert.equal(accessPolicy('DELETE', `devices/${installId}`), 'staff');
  assert.equal(accessPolicy('GET', 'devices'), 'admin');
  for (const [method, path] of [['GET', `devices/${installId}`], ['PUT', 'devices'], ['DELETE', 'devices'], ['POST', `devices/${installId}`], ['PUT', 'devices/x'], ['PUT', `devices/${installId}/x`], ['PUT', `devices/${installId.toUpperCase()}`], ['PATCH', 'devices']] as const)
    assert.equal(accessPolicy(method, path), undefined, method + ' ' + path);
  const identity = (over: Partial<Identity>): Identity => ({ id: 'a'.repeat(24), username: 'u', name: 'U', role: 'user', cities: [], ...over });
  assert.equal(canAccessAdminRoute(identity({}), 'GET', 'devices'), false);
  assert.equal(canAccessAdminRoute(identity({ role: 'admin' }), 'GET', 'devices'), true);
  assert.equal(canAccessAdminRoute(identity({}), 'POST', 'devices'), true);
});

test('store (branch) logins may register their phone but never list devices', () => {
  const store = { id: 'a'.repeat(24), username: 's', name: 'S', role: 'user', cities: [], accountType: 'branch' } as Identity;
  assert.equal(canAccessAdminRoute(store, 'POST', 'devices'), true);
  assert.equal(canAccessAdminRoute(store, 'PUT', `devices/${installId}`), true);
  assert.equal(canAccessAdminRoute(store, 'DELETE', `devices/${installId}`), true);
  assert.equal(canAccessAdminRoute(store, 'GET', 'devices'), false);
  assert.equal(storeAccountRouteAllowed('GET', 'devices'), false);
  assert.equal(storeAccountRouteAllowed('PUT', 'devices/not-a-uuid'), false);
});

test('devices are served by the new API, unwrapped, with no query allowed', () => {
  assert.equal(usesCommerceApi('devices'), true);
  assert.equal(usesCommerceApi(`devices/${installId}`), true);
  assert.equal(usesCommerceApi('products'), false);
  assert.equal(upstreamQuery('devices', new URLSearchParams()), '');
  assert.throws(() => upstreamQuery('devices', new URLSearchParams('limit=5')));
  const saved = { installId, lastSeenAt: new Date().toISOString() };
  assert.deepEqual(projectAdminResponse('devices', { data: saved, requestId: crypto.randomUUID() }), saved);
  assert.deepEqual(projectAdminResponse(`devices/${installId}`, { data: { removed: true }, requestId: crypto.randomUUID() }), { removed: true });
  assert.deepEqual(projectAdminResponse('devices', { data: { items: [] }, requestId: crypto.randomUUID() }), { items: [] });
  assert.throws(() => projectAdminResponse('devices', { data: { installId, token }, requestId: crypto.randomUUID() }));
  assert.throws(() => projectAdminResponse('devices', saved)); // The envelope is required.
});

test('device calls stay out of the staff activity log', () => {
  for (const url of [`/api/v1/admin/devices/${installId}`, '/api/v1/admin/devices']) assert.equal(quiet.test(activityRoute(url)), true, url);
  assert.equal(quiet.test(activityRoute('/api/v1/admin/products')), false);
});

test('flag off: the routes are not installed at all', () => {
  assert.equal(androidAppEnabled({}), false);
  assert.equal(androidAppEnabled({ ANDROID_APP_ENABLED: 'false' }), false);
  assert.equal(androidAppEnabled({ ANDROID_APP_ENABLED: '1' }), false);
  assert.equal(androidAppEnabled({ ANDROID_APP_ENABLED: 'true' }), true);
  const router = express.Router(), before = router.stack.length;
  installDeviceRoutes(router, async () => { throw new Error('no database'); }, ['https://admin.example'], async () => { throw new Error('no identity'); }, {});
  assert.equal(router.stack.length, before);
  installDeviceRoutes(router, async () => { throw new Error('x'); }, [], async () => { throw new Error('x'); }, { ANDROID_APP_ENABLED: 'true' });
  assert.equal(router.stack.length, before + 4);
});

async function appStatus(enabled: boolean, method: string, path: string, headers: Record<string, string> = {}, payload?: unknown) {
  const previous = process.env.ANDROID_APP_ENABLED;
  if (enabled) process.env.ANDROID_APP_ENABLED = 'true'; else delete process.env.ANDROID_APP_ENABLED;
  const server = createServer(createApp({ database: { mode: 'disabled', checkReadiness: async () => true }, logger: createLogger({ service: 'api', environment: 'development', write: () => undefined }),
    webOrigin: 'http://localhost:3000' }));
  if (previous === undefined) delete process.env.ANDROID_APP_ENABLED; else process.env.ANDROID_APP_ENABLED = previous;
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, { method, headers: { ...(payload ? { 'content-type': 'application/json' } : {}), ...headers }, ...(payload ? { body: JSON.stringify(payload) } : {}) });
    return response.status;
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}

test('through the real application: flag off is a 404, flag on is reached and asks for a session', async () => {
  const headers = { origin: 'http://localhost:3000', 'x-csrf-protection': '1' };
  for (const [method, path, payload] of [['POST', '/api/v1/admin/devices', good], ['PUT', `/api/v1/admin/devices/${installId}`, { appVersion: '1.0.0', androidVersion: '17', permissions }],
    ['DELETE', `/api/v1/admin/devices/${installId}`, undefined], ['GET', '/api/v1/admin/devices', undefined]] as const) {
    assert.equal(await appStatus(false, method, path, headers, payload), 404, 'off ' + method);
    const on = await appStatus(true, method, path, headers, payload);
    assert.ok(on === 401 || on === 403, `on ${method} gave ${on}`);
  }
});
