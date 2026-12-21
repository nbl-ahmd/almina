import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { createLogger } from '@almina/config/logger';
import { readWebApiSecret, serverIdentity, visitorIdentity } from '@almina/config/web-identity';
import { createApp } from '../apps/api/src/app.js';
import { createCallerQuota } from '../apps/api/src/http/caller-quota.js';

const { createLegacyApp } = createRequire(import.meta.url)('../backend/app.js');
const secret = 'synthetic-web-api-secret-0123456789';
const web = (visitor?: string, key = secret): Record<string, string> => ({ 'x-almina-web-key': key, ...(visitor ? { 'x-almina-client-ip': visitor } : {}) });

async function serve(t: TestContext, app: RequestListener) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  /** The status of each of `count` identical requests. */
  return async (path: string, headers: Record<string, string> = {}, count = 1, method = 'GET') => {
    const statuses: number[] = [];
    for (let i = 0; i < count; i++) {
      const response = await fetch(origin + path, { method, headers });
      await response.body?.cancel();
      statuses.push(response.status);
    }
    return statuses;
  };
}
const versioned = (lines: string[], options: Partial<Parameters<typeof createApp>[0]> = {}) => createApp({
  database: { mode: 'disabled', checkReadiness: async () => true },
  logger: createLogger({ service: 'api', environment: 'production', level: 'warn', write: line => lines.push(line) }),
  rateLimit: 3, webServerRateLimit: 6, ...options,
});
const refused = (statuses: number[]) => statuses.filter(status => status === 429).length;

test('without a configured secret the identity headers change nothing', async t => {
  const call = await serve(t, versioned([]));
  assert.equal(refused(await call('/api/v1/nothing', web('203.0.113.1'), 3)), 0);
  assert.deepEqual(await call('/api/v1/nothing', web('203.0.113.2')), [429]);
  assert.deepEqual(await call('/api/v1/nothing', web()), [429]);
});

test('a missing or wrong key cannot choose its own bucket', async t => {
  const call = await serve(t, versioned([], { webApiSecret: secret }));
  assert.equal(refused(await call('/api/v1/nothing', {}, 3)), 0);
  assert.deepEqual(await call('/api/v1/nothing', { 'x-almina-client-ip': '203.0.113.1' }), [429]);
  assert.deepEqual(await call('/api/v1/nothing', web('203.0.113.2', 'wrong-key-'.repeat(4))), [429]);
  assert.deepEqual(await call('/api/v1/nothing', web(undefined, 'wrong-key-'.repeat(4))), [429]);
});

test('the web server is counted by visitor, and apart from visitors for its own reads', async t => {
  const lines: string[] = [];
  const call = await serve(t, versioned(lines, { webApiSecret: secret }));
  assert.equal(refused(await call('/api/v1/nothing', web(), 6)), 0);
  assert.equal(refused(await call('/api/v1/nothing', web('not-an-address'), 2)), 2, 'an unusable address falls back to the server bucket');
  // A crawl that spends the server allowance leaves shoppers and staff theirs.
  assert.equal(refused(await call('/api/v1/nothing', web('203.0.113.1'), 3)), 0);
  assert.equal(refused(await call('/api/v1/nothing', web('203.0.113.1'))), 1);
  assert.equal(refused(await call('/api/v1/nothing', web('203.0.113.2'), 3)), 0);
  // Direct and through-the-storefront calls from one address share one allowance.
  assert.equal(refused(await call('/api/v1/nothing', web('127.0.0.1'), 3)), 0);
  assert.equal(refused(await call('/api/v1/nothing')), 1);
  const logged = lines.map(line => JSON.parse(line)).filter(line => line.event === 'rate_limited');
  assert.deepEqual(logged.map(line => [line.limiter, line.caller, line.route]),
    [['api', 'web-server', '/api/v1/nothing'], ['api', 'web-visitor', '/api/v1/nothing'], ['api', 'direct', '/api/v1/nothing']]);
  assert.doesNotMatch(lines.join('\n'), /203\.0\.113|synthetic-web-api/);
});

test('each web server address has its own render allowance', async t => {
  const call = await serve(t, versioned([], { webApiSecret: secret, trustProxy: ['127.0.0.1'] }));
  const from = (address: string) => ({ ...web(), 'x-forwarded-for': address });
  assert.equal(refused(await call('/api/v1/nothing', from('198.51.100.1'), 7)), 1);
  assert.equal(refused(await call('/api/v1/nothing', from('198.51.100.2'), 6)), 0);
});

test('search has the same split with its own limit', async t => {
  const call = await serve(t, versioned([], { webApiSecret: secret, rateLimit: 500 }));
  const first = await call('/api/v1/search?q=ab', web('203.0.113.1'), 101);
  assert.equal(refused(first.slice(0, 100)), 0);
  assert.equal(first[100], 429);
  assert.equal(refused(await call('/api/v1/search?q=ab', web('203.0.113.2'))), 0);
});

test('sign-in limits ignore the visitor the web server names', async t => {
  const lines: string[] = [];
  const logger = createLogger({ service: 'api', environment: 'production', level: 'warn', write: line => lines.push(line) });
  const retained = await serve(t, createLegacyApp({ origins: [], development: true, routers: {}, webApiSecret: secret, logger }));
  for (const [call, path] of [[await serve(t, versioned([], { webApiSecret: secret, rateLimit: 120 })), '/api/v1/auth/login'], [retained, '/api/auth/login']] as const) {
    const statuses: number[] = [];
    for (let i = 1; i <= 11; i++) statuses.push(...await call(path, web(`198.51.100.${i}`), 1, 'POST'));
    assert.equal(refused(statuses.slice(0, 10)), 0, path);
    assert.equal(statuses[10], 429, path);
  }
});

test('the retained routes keep 120 a minute for each caller and give web renders their own allowance', async t => {
  const lines: string[] = [];
  const logger = createLogger({ service: 'api', environment: 'production', level: 'warn', write: line => lines.push(line) });
  const call = await serve(t, createLegacyApp({ origins: [], development: true, routers: {}, webApiSecret: secret, logger }));
  assert.equal(refused(await call('/api/nothing', {}, 120)), 0);
  assert.equal(refused(await call('/api/nothing')), 1);
  assert.equal(refused(await call('/api/nothing', web(), 121)), 0);
  assert.equal(refused(await call('/api/nothing', web('203.0.113.1'), 120)), 0);
  assert.equal(refused(await call('/api/nothing', web('203.0.113.1'))), 1);
  // These refusals used to leave no trace at all.
  assert.deepEqual(lines.map(line => JSON.parse(line)).filter(line => line.event === 'rate_limited').map(line => [line.limiter, line.caller]),
    [['legacy', 'direct'], ['legacy', 'web-visitor']]);
});

test('without a secret the retained routes still count one address together', async t => {
  const call = await serve(t, createLegacyApp({ origins: [], development: true, routers: {} }));
  assert.equal(refused(await call('/api/nothing', web('203.0.113.1'), 120)), 0);
  assert.equal(refused(await call('/api/nothing', web('203.0.113.2'))), 1);
});

test('the web server sends nothing until configured, and an address only from Vercel on a visitor call', () => {
  const incoming = new Headers({ 'x-vercel-forwarded-for': '203.0.113.9', 'x-almina-client-ip': '198.51.100.1' });
  const configured = { WEB_API_SHARED_SECRET: secret, VERCEL: '1' };
  assert.deepEqual(serverIdentity({}), {});
  assert.deepEqual(visitorIdentity(incoming, { VERCEL: '1' }), {});
  assert.equal(readWebApiSecret('too-short'), undefined);
  assert.deepEqual(serverIdentity(configured), { 'x-almina-web-key': secret });
  assert.deepEqual(visitorIdentity(incoming, configured), web('203.0.113.9'));
  assert.deepEqual(visitorIdentity(incoming, { WEB_API_SHARED_SECRET: secret }), web(), 'off Vercel the header could be forged');
  assert.deepEqual(visitorIdentity(new Headers({ 'x-real-ip': '1.1.1.1, 2.2.2.2' }), configured), web());
});

test('every storefront API caller identifies itself, and shared reads never name a visitor', () => {
  const root = new URL('../apps/web/src/', import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(file => /\.tsx?$/.test(file));
  const read = (file: string) => readFileSync(new URL(file.split('/').map(encodeURIComponent).join('/'), root), 'utf8');
  const callers = files.filter(file => /\bfetch(Read|er)?\(/.test(read(file)) && /API_ORIGIN|source\.(api|legacy)|apiOrigin/.test(read(file)));
  assert.ok(callers.length >= 15);
  assert.deepEqual(callers.filter(file => !/(server|visitor)Identity/.test(read(file))), []);
  for (const file of ['lib/server/catalog.ts', 'lib/server/sitemap.ts', 'lib/public-cache-known.ts', 'app/cdn/[kind]/[filename]/route.ts', 'app/feeds/[channel]/route.ts']) {
    assert.doesNotMatch(read(file), /visitorIdentity/, file);
  }
});

test('the shopper address and browser string are taken only from a storefront server that holds the shared key', () => {
  const quota = createCallerQuota({ secret });
  const request = (headers: Record<string, string>, ip = '10.0.0.1') => ({ headers, ip }) as never;
  const agent = { 'x-almina-client-ua': 'synthetic-browser' };
  assert.equal(quota.visitorAddress(request({ ...web('203.0.113.9') })), '203.0.113.9');
  assert.equal(quota.visitorAgent(request({ ...web('203.0.113.9'), ...agent })), 'synthetic-browser');
  assert.equal(quota.visitorAddress(request({ ...web('203.0.113.9', 'wrong-key-wrong-key-wrong-key-0000') })), undefined);
  assert.equal(quota.visitorAddress(request({ 'x-almina-client-ip': '203.0.113.9' })), undefined, 'no key: a visitor cannot choose their own address');
  assert.equal(quota.visitorAddress(request(web('not-an-address'))), undefined);
  assert.equal(quota.visitorAgent(request({ ...web(), ...agent })), undefined, 'a string without a vouched address is ignored');
  assert.equal(quota.visitorAgent(request({ ...web('203.0.113.9'), 'x-almina-client-ua': 'x'.repeat(401) })), undefined);
  assert.equal(createCallerQuota({}).visitorAddress(request({ ...web('203.0.113.9') })), undefined, 'without a configured secret nothing is trusted');
});
