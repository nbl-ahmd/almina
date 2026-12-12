// The signed handoff between the web app and the public API: per-visitor limits behind the web app, no new trust for anyone else.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLogger } from '../packages/config/src/logger';
import { gatewayHeader, gatewaySecret, readGatewayToken, serverToken, visitorToken } from '../packages/config/src/gateway';
import { createApp } from '../apps/api/src/app';
import { retainedRuntimeConfiguration } from '../apps/api/src/modules/operations/runtime';
import { serverCallerHeaders, visitorCallerHeaders } from '../apps/web/src/lib/server/api-caller';

const require = createRequire(import.meta.url);
const { createLegacyApp } = require('../backend/app.js');
const secret = 'synthetic-gateway-secret-of-32-chars!', other = 'another-synthetic-gateway-secret-32-chars';
const origins = ['https://shop.example.invalid'];
const logger = createLogger({ service: 'api', environment: 'production', write: () => undefined });
const visitor = (address: string, now?: number) => ({ [gatewayHeader]: visitorToken(secret, address, now) });
const forged: Record<string, string>[] = [
  { 'X-Forwarded-For': '203.0.113.7' }, { 'X-Vercel-Forwarded-For': '203.0.113.8' }, { 'X-Real-IP': '203.0.113.9' },
  { [gatewayHeader]: 'v1;server' }, { [gatewayHeader]: serverToken(other) }, { [gatewayHeader]: visitorToken(other, '203.0.113.10') },
  { [gatewayHeader]: visitorToken(secret, '203.0.113.11', Date.now() - 10 * 60_000) },
  { [gatewayHeader]: visitorToken(secret, '203.0.113.12').replace('203.0.113.12', '203.0.113.13') },
];

async function serve(app: RequestListener, run: (origin: string) => Promise<void>) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
const status = async (url: string, headers: Record<string, string> = {}, init: RequestInit = {}) => {
  const response = await fetch(url, { ...init, headers });
  await response.body?.cancel();
  return response.status;
};

test('only a token signed with the shared secret, and a recent one for a visitor, is believed', () => {
  const now = Date.now();
  assert.deepEqual(readGatewayToken(secret, serverToken(secret)), { kind: 'server' });
  assert.equal(serverToken(secret), serverToken(secret), 'stable, so Next keeps one cache entry');
  for (const address of ['198.51.100.4', '2001:db8::17'])
    assert.deepEqual(readGatewayToken(secret, visitorToken(secret, address, now), now), { kind: 'visitor', address });
  for (const value of [undefined, '', 'v1;server', 'x'.repeat(500), serverToken(other), visitorToken(secret, 'not-an-address', now),
    visitorToken(secret, '198.51.100.4', now - 121_000), visitorToken(secret, '198.51.100.4', now + 121_000)])
    assert.equal(readGatewayToken(secret, value, now), undefined, String(value));
  assert.equal(gatewaySecret('too-short'), undefined);
  assert.equal(gatewaySecret(undefined), undefined);
});

for (const [name, build] of [
  ['versioned API', (limit?: string) => createApp({ database: { mode: 'disabled', checkReadiness: async () => true } as never, logger, gatewaySecret: limit })],
  ['retained API', (limit?: string) => createLegacyApp({ origins, routers: {}, logger, gatewaySecret: limit, getCommerceDb: async () => assert.fail('no database') })],
] as const) {
  const path = name === 'versioned API' ? '/api/v1/unknown-route' : '/api/unknown-route';
  test(`${name}: visitors behind one web server are limited separately and nothing unsigned changes a limit`, async () => {
    await serve(build(secret) as RequestListener, async origin => {
      // A direct caller keeps one bucket whatever it claims about itself.
      for (let index = 0; index <= 120; index++)
        assert.equal(await status(origin + path, forged[index % forged.length]), index < 120 ? 404 : 429, `direct ${index}`);
      // The same connection address, vouched for by the web app, is a different shopper with the same 120.
      for (let index = 0; index <= 120; index++)
        assert.equal(await status(origin + path, visitor('198.51.100.20')), index < 120 ? 404 : 429, `visitor ${index}`);
      assert.equal(await status(origin + path, visitor('198.51.100.21')), 404);
      // The web server's own reads have ten times one client's allowance, and are still bounded.
      for (let index = 0; index <= 1200; index++)
        assert.equal(await status(origin + path, { [gatewayHeader]: serverToken(secret) }), index < 1200 ? 404 : 429, `server ${index}`);
    });
  });
  test(`${name}: without a configured secret the header is ignored`, async () => {
    await serve(build(undefined) as RequestListener, async origin => {
      for (let index = 0; index <= 120; index++)
        assert.equal(await status(origin + path, visitor(`198.51.100.${index}`)), index < 120 ? 404 : 429);
    });
  });
}

test('sign-in is limited per visitor and the web server never gets a larger sign-in allowance', async () => {
  const addresses: string[] = [];
  const auth = { limitLogin: async (_username: string, address: string) => { addresses.push(address); },
    login: async () => { throw Object.assign(new Error('UNAUTHORIZED'), { statusCode: 401, code: 'UNAUTHORIZED' }); } };
  const app = createLegacyApp({ origins, development: true, gatewaySecret: secret, auth, logger,
    routers: { auth: require('../backend/routes/Login.js')(auth, true) } });
  await serve(app, async origin => {
    const signIn = (headers: Record<string, string>) => status(origin + '/api/auth/login',
      { ...headers, Origin: origins[0]!, 'X-CSRF-Protection': '1', 'Content-Type': 'application/json' },
      { method: 'POST', body: JSON.stringify({ username: 'synthetic', password: 'synthetic-password' }) });
    for (let index = 0; index <= 10; index++) assert.equal(await signIn(visitor('198.51.100.30')), index < 10 ? 401 : 429);
    assert.equal(await signIn(visitor('198.51.100.31')), 401);
    for (let index = 0; index <= 10; index++) assert.equal(await signIn({ [gatewayHeader]: serverToken(secret) }), index < 10 ? 401 : 429);
  });
  assert.deepEqual([...new Set(addresses)], ['198.51.100.30', '198.51.100.31', '127.0.0.1']);
});

test('the retained server accepts a long secret and starts without one that is too short', () => {
  const base = { APP_ENV: 'production', NODE_ENV: 'production', AUTH_ALLOWED_ORIGINS: origins[0]!, MONGODB_URI: 'mongodb://127.0.0.1:27017/synthetic' };
  assert.equal(retainedRuntimeConfiguration({ ...base, WEB_GATEWAY_SECRET: secret }).gatewaySecret, secret);
  for (const WEB_GATEWAY_SECRET of [undefined, '', 'x'.repeat(31)])
    assert.equal(retainedRuntimeConfiguration({ ...base, WEB_GATEWAY_SECRET }).gatewaySecret, undefined);
});

test('the web app signs only the address Vercel reports, and stays silent without a secret', () => {
  const incoming = new Headers({ 'x-real-ip': '198.51.100.40', 'x-forwarded-for': '203.0.113.1', 'x-vercel-forwarded-for': '203.0.113.2' });
  const address = (headers: Record<string, string>) => readGatewayToken(secret, headers[gatewayHeader]);
  assert.deepEqual(address(visitorCallerHeaders(incoming, { WEB_GATEWAY_SECRET: secret, VERCEL: '1' })), { kind: 'visitor', address: '198.51.100.40' });
  // Elsewhere a visitor can send these headers itself. With no usable address a visitor's call stays unsigned.
  assert.deepEqual(visitorCallerHeaders(incoming, { WEB_GATEWAY_SECRET: secret }), {});
  assert.deepEqual(visitorCallerHeaders(new Headers(), { WEB_GATEWAY_SECRET: secret, VERCEL: '1' }), {});
  assert.deepEqual(visitorCallerHeaders(new Headers({ 'x-real-ip': '203.0.113.3, 198.51.100.40' }), { WEB_GATEWAY_SECRET: secret, VERCEL: '1' }), {});
  assert.deepEqual(address(serverCallerHeaders({ WEB_GATEWAY_SECRET: secret })), { kind: 'server' });
  assert.deepEqual(visitorCallerHeaders(incoming, { VERCEL: '1' }), {});
  assert.deepEqual(serverCallerHeaders({}), {});
});

test('every web module that calls the API says who it is calling for', () => {
  const root = 'apps/web/src';
  const missing = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(file => /\.tsx?$/.test(file)).filter(file => {
    const source = readFileSync(join(root, file), 'utf8');
    return /API_ORIGIN|apiOrigin/.test(source) && /\bfetch(?:Read)?\)?\(/.test(source)
      && !/serverCallerHeaders|visitorCallerHeaders|currentVisitorHeaders/.test(source);
  });
  assert.deepEqual(missing, []);
});
