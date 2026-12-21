import assert from 'node:assert/strict';
import test from 'node:test';

// Routing in the analytics client: Meta only with permission, and revoked on withdrawal. PostHog and Google stay off.
const origin = 'https://shop.example.invalid';
const scripts: string[] = [];
const win = { location: { origin, hostname: 'shop.example.invalid', href: `${origin}/categories/vitamins`, pathname: '/categories/vitamins' }, addEventListener: () => undefined, requestIdleCallback: (callback: () => void) => callback() } as Record<string, unknown>;
Object.assign(globalThis, { window: win, document: { readyState: 'complete', referrer: '', cookie: '_fbp=fb.1.2.3', head: { append: (script: { src: string }) => { scripts.push(script.src); } }, createElement: () => ({}) } });
const settings = { key: `phc_${'a'.repeat(40)}`, host: 'https://eu.i.posthog.com', cookieless: false, meta: '123456789012345' };
const queue = () => ((win.fbq as { queue: unknown[][] } | undefined)?.queue ?? []);
const names = () => queue().filter(c => c[0] === 'trackSingle').map(c => c[2]);

test('Meta loads only with permission, sends mapped events, and is revoked on withdrawal', async () => {
  const { configureAnalytics, track } = await import('../apps/web/src/lib/analytics/client');
  configureAnalytics(settings, 'anonymous', 'off');
  track('$pageview');
  assert.equal(scripts.length, 0, 'no anonymous or cookieless ping reaches Meta');
  assert.equal(win.fbq, undefined);
  configureAnalytics(settings, 'full', 'granted');
  assert.deepEqual(scripts, ['https://connect.facebook.net/en_US/fbevents.js']);
  assert.equal(queue().some(c => c[0] === 'init'), true);
  assert.equal(queue().some(c => c[0] === 'set' && c[1] === 'autoConfig' && c[2] === false), true, 'automatic configuration is off');
  queue().length = 0;
  track('checkout_started', { item_count: 2 });
  track('search_performed', { search_term: 'aspirin' });
  assert.deepEqual(names(), ['InitiateCheckout'], 'only the listed events leave');
  queue().length = 0;
  configureAnalytics(settings, 'off', 'off');
  assert.equal(queue().some(c => c[0] === 'consent' && c[1] === 'revoke'), true);
  queue().length = 0;
  track('checkout_started', { item_count: 2 });
  assert.deepEqual(names(), [], 'nothing is sent after withdrawal');
});

test('a privacy signal blocks Meta even with permission', async () => {
  const { configureAnalytics, track } = await import('../apps/web/src/lib/analytics/client');
  Object.defineProperty(globalThis, 'navigator', { value: { globalPrivacyControl: true }, configurable: true });
  queue().length = 0;
  configureAnalytics(settings, 'full', 'granted');
  track('checkout_started', { item_count: 1 });
  assert.deepEqual(names(), []);
});
