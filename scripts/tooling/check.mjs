// Two test tiers. `quick` is for work in progress; `ship` is the full gate and runs before any production deploy.
//   npm run check:quick -- tests/e2e/<spec for the area you changed>.spec.ts
//   npm run check:ship
// E2E_ADMIN_HOST=second runs the quick browser specs on the admin address. Left out of both tiers on purpose:
// search-atlas (needs a real Atlas cluster) and the dependency audit (CI runs it on the pull request).
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const [tier, ...extra] = process.argv.slice(2);
if (!['quick', 'ship'].includes(tier)) throw new Error('Use: node scripts/tooling/check.mjs quick|ship [browser spec files]');
const logs = `${root}.verification-results/check/`;
mkdirSync(logs, { recursive: true });

// Core shopper and staff journeys, about four minutes. Add a spec here only if every change should wait for it.
const quickSpecs = ['admin-host', 'admin', 'commerce', 'customer-account', 'navigation', 'public-routes', 'search', 'storefront', 'wholesale']
  .map(name => `tests/e2e/${name}.spec.ts`);
const adminSpecs = readdirSync(`${root}tests/e2e`).filter(file => file.endsWith('.spec.ts') && /\badminOrigin\b/.test(readFileSync(`${root}tests/e2e/${file}`, 'utf8')))
  .map(file => `tests/e2e/${file}`);

const env = { ...process.env, AL_MINA_ISOLATED_BUILD: '1' };
for (const name of ['APP_ENV', 'WEB_ORIGIN', 'ADMIN_ORIGIN', 'API_ORIGIN', 'LEGACY_API_ORIGIN', 'STOREFRONT_REDIRECTS_VERIFIED', 'E2E_ADMIN_HOST']) delete env[name];
const buildEnv = { APP_ENV: 'development', WEB_ORIGIN: 'http://127.0.0.1:4710', API_ORIGIN: 'http://127.0.0.1:4711', LEGACY_API_ORIGIN: 'http://127.0.0.1:4711', STOREFRONT_REDIRECTS_VERIFIED: 'true' };
const failed = [];
const secondHost = process.env.E2E_ADMIN_HOST ? { E2E_ADMIN_HOST: process.env.E2E_ADMIN_HOST } : {};

function run(name, command, args, extraEnv = {}) {
  const started = Date.now(), log = createWriteStream(`${logs}${name}.log`);
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd: root, env: { ...env, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false });
    child.on('close', code => {
      log.end();
      console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name}  ${Math.round((Date.now() - started) / 1000)}s${code === 0 ? '' : `  (.verification-results/check/${name}.log)`}`);
      if (code !== 0) failed.push(name);
      resolve(code === 0);
    });
  });
}
// --ignore-scripts skips the pre* hooks: the commerce build runs once here, so parallel steps never rebuild over each other.
const script = (name, label = name, extraEnv) => run(label.replaceAll(':', '-'), 'npm', ['run', '--ignore-scripts', name], extraEnv);
const browser = (label, specs, extraEnv) => run(label, 'npx', ['--no-install', 'playwright', 'test', ...specs], extraEnv);
function stop() { console.log(failed.length ? `Failed: ${failed.join(', ')}` : `All ${tier} checks passed.`); process.exit(failed.length ? 1 : 0); }

if (!await script('build:commerce')) stop();
// test:security is not listed: both of its files are part of test:api.
await Promise.all(['typecheck', 'lint', 'test:unit', 'test:api'].map(name => script(name)));
if (tier === 'ship') {
  await run('integration', 'node', ['scripts/tooling/test-commerce-integration.mjs']);
  // Test files that none of the package.json lists name.
  await run('integration-unlisted', 'node', ['scripts/tooling/test-commerce-integration.mjs', 'tests/review-requests-integration.test.ts', 'tests/vat-receipts-integration.test.ts']);
  await run('unit-unlisted', 'npx', ['--no-install', 'tsx', '--test', 'tests/cart-display.test.ts', 'tests/merchandising.test.ts', 'tests/release-gate.test.ts']);
}
if (!await script('build:foundation', 'build', buildEnv)) stop();
if (tier === 'quick') await browser('browser-quick', [...new Set([...quickSpecs, ...extra])], secondHost);
else {
  await browser('browser-full', []);
  await browser('browser-admin-host', adminSpecs, { E2E_ADMIN_HOST: 'second' });
  await script('smoke:seo');
}
stop();
