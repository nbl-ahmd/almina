import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { assertExclusiveLoopbackPorts, fixtureHealth, monitorOwnedChild } from './e2e-ownership.mjs';
import { createRequire } from 'node:module';
import { createServer, get } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, createWriteStream } from 'node:fs';

const root = new URL('../../', import.meta.url);
const require = createRequire(new URL('apps/web/package.json', root));
const children = [];
const runId = randomUUID();
await new Promise((resolve, reject) => mkdir(new URL('.verification-results/', root), { recursive: true }, error => error ? reject(error) : resolve()));
const log = createWriteStream(new URL('.verification-results/e2e-servers.log', root));
const cleanEnvironment = Object.fromEntries(Object.entries({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
  TEST_MONGOD_PATH: process.env.TEST_MONGOD_PATH, AL_MINA_ISOLATED_BUILD: process.env.AL_MINA_ISOLATED_BUILD, AL_MINA_VERIFICATION_TAG: process.env.AL_MINA_VERIFICATION_TAG,
  AL_MINA_FIXTURE_RUN_ID: runId, APP_ENV: 'development',
  // Browser tests reset their database between cases, so shared storefront caching is off here; the cache smoke covers it.
  CATALOG_CACHE_SECONDS: process.env.CATALOG_CACHE_SECONDS ?? '0', DATABASE_MODE: 'disabled', CLOUDINARY_CLOUD_NAME: 'synthetic', NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production',
}).filter(([, value]) => value !== undefined));
function launch(args, cwd, env = {}) {
  const child = spawn(process.execPath, args, { cwd: fileURLToPath(cwd), env: { ...cleanEnvironment, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false });
  monitorOwnedChild(child, () => stopping, () => {
    process.exitCode = 1; console.error('Owned E2E child exited; verification stopped');
    void stop();
  });
  children.push(child); return child;
}
async function wait(url, child, expected) {
  for (let attempt = 0; attempt < 600; attempt++) {
    if (child.exitCode !== null || process.exitCode) throw new Error('E2E server exited; inspect .verification-results/e2e-servers.log');
    try {
      const response = await new Promise((resolve, reject) => {
        const request = get(url, { headers: { connection: 'close' }, timeout: 1000 }, response => {
          let body = ''; response.setEncoding('utf8'); response.on('data', chunk => { body += chunk; });
          response.on('end', () => resolve({ status: response.statusCode, body })); response.on('error', reject);
        });
        request.on('timeout', () => request.destroy(new Error('Startup probe timeout'))); request.on('error', reject);
      });
      if (response.status === 200 && (!expected || response.body === expected)) return;
    } catch { /* Startup only. */ }
    await delay(100);
  }
  throw new Error('E2E server startup timed out');
}
let ready;
let stopping = false;
let shutdown;
function stop() {
  if (shutdown) return shutdown;
  stopping = true;
  shutdown = (async () => {
    ready?.closeAllConnections(); ready?.close();
    await Promise.all(children.map(async child => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM');
      await Promise.race([exited, delay(10000)]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL'); await Promise.race([exited, delay(1000)]);
      }
    }));
    log.end();
  })();
  return shutdown;
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { void stop().then(() => process.exit(process.exitCode ?? 0)); });
try {
  await assertExclusiveLoopbackPorts([4709, 4710, 4711, 4720, 4730, 4740, 4750, 4751, 4752]);
  const catalog = launch(['scripts/tooling/storefront-fixture.mjs'], root, { PORT: '4711', PAGINATED_FIXTURE: '1' });
  const commerce = launch(['--import', 'tsx', 'scripts/tooling/e2e-commerce-fixture.mts'], root, { COMMERCE_TELEMETRY_ENABLED: 'true' });
  await Promise.all([wait('http://127.0.0.1:4711/__fixture/health', catalog, fixtureHealth('almina-synthetic-catalog', runId)),
    wait('http://127.0.0.1:4730/__fixture/health', commerce, fixtureHealth('almina-verification-commerce', runId))]);
  const next = require.resolve('next/dist/bin/next');
  const storefront = launch([next, 'start', '--hostname', '127.0.0.1', '--port', '4710'], new URL('apps/web/', root), {
    WEB_ORIGIN: 'http://127.0.0.1:4710', API_ORIGIN: 'http://127.0.0.1:4711', LEGACY_API_ORIGIN: 'http://127.0.0.1:4711', STOREFRONT_REDIRECTS_VERIFIED: 'true',
  });
  const admin = launch([next, 'start', '--hostname', '127.0.0.1', '--port', '4720'], new URL('apps/web/', root), {
    WEB_ORIGIN: 'http://127.0.0.1:4720', ADMIN_ORIGIN: 'http://localhost:4720', API_ORIGIN: 'http://127.0.0.1:4730', LEGACY_API_ORIGIN: 'http://127.0.0.1:4730', CLOUDINARY_CLOUD_NAME: 'synthetic',
  });
  // The only server with analytics configured; its provider host does not resolve and tests intercept it.
  const analytics = launch([next, 'start', '--hostname', '127.0.0.1', '--port', '4750'], new URL('apps/web/', root), {
    WEB_ORIGIN: 'http://127.0.0.1:4750', API_ORIGIN: 'http://127.0.0.1:4730', LEGACY_API_ORIGIN: 'http://127.0.0.1:4730', CHECKOUT_ENABLED: 'true',
    POSTHOG_PROJECT_KEY: 'phc_syntheticSyntheticSynthetic000', POSTHOG_HOST: 'https://analytics.example.invalid', POSTHOG_COOKIELESS_ENABLED: 'true', GA4_MEASUREMENT_ID: 'G-SYNTHETIC0',
  });
  // Google in advanced consent mode, PostHog left off: only the Google tag is under test here.
  const advanced = launch([next, 'start', '--hostname', '127.0.0.1', '--port', '4751'], new URL('apps/web/', root), {
    WEB_ORIGIN: 'http://127.0.0.1:4751', API_ORIGIN: 'http://127.0.0.1:4730', LEGACY_API_ORIGIN: 'http://127.0.0.1:4730', CHECKOUT_ENABLED: 'true',
    POSTHOG_PROJECT_KEY: 'phc_syntheticSyntheticSynthetic000', POSTHOG_HOST: 'https://analytics.example.invalid', GA4_MEASUREMENT_ID: 'G-SYNTHETIC0', GA4_CONSENT_MODE: 'advanced',
  });
  const checkout = launch([next, 'start', '--hostname', '127.0.0.1', '--port', '4740'], new URL('apps/web/', root), {
    WEB_ORIGIN: 'http://127.0.0.1:4740', ADMIN_ORIGIN: 'http://localhost:4740', API_ORIGIN: 'http://127.0.0.1:4730', LEGACY_API_ORIGIN: 'http://127.0.0.1:4730', CHECKOUT_ENABLED: 'true', STRIPE_TEST_ENABLED:'true', COMMERCE_TELEMETRY_ENABLED: 'true',
  });
  // Shop and admin on two host names, neither the address the server listens on, with the admin already moved.
  // It listens on `localhost`: bound to 127.0.0.1, `next start` takes its own proxy rewrites for another site and loops.
  // IPv4 first: where `localhost` resolves to ::1 (Linux CI), it would otherwise be out of reach at 127.0.0.1.
  const twoHosts = launch([next, 'start', '--hostname', 'localhost', '--port', '4752'], new URL('apps/web/', root), {
    WEB_ORIGIN: 'http://shop.localhost:4752', ADMIN_ORIGIN: 'http://admin.localhost:4752', ADMIN_HOST_MODE: 'moved', API_ORIGIN: 'http://127.0.0.1:4730', LEGACY_API_ORIGIN: 'http://127.0.0.1:4730',
    NODE_OPTIONS: '--dns-result-order=ipv4first',
  });
  await Promise.all([wait('http://127.0.0.1:4752/cart', twoHosts), wait('http://127.0.0.1:4710/cart', storefront), wait('http://127.0.0.1:4720/admin/login', admin), wait('http://127.0.0.1:4740/checkout', checkout),
    wait('http://127.0.0.1:4750/cart', analytics), wait('http://127.0.0.1:4751/cart', advanced)]);
  ready = createServer((_req, res) => res.end('almina-e2e-ready'));
  await new Promise((resolve, reject) => { ready.once('error', reject); ready.listen(4709, '127.0.0.1', resolve); });
} catch (error) { console.error(error.message); await stop(); process.exitCode = 1; }
