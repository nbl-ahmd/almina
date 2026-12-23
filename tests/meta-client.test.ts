import assert from 'node:assert/strict';
import test from 'node:test';

// Routing in the analytics client: Meta only with permission, and revoked on withdrawal. PostHog and Google stay off.
const origin = 'https://shop.example.invalid';
const scripts: string[] = [];
let tag: { onload?: () => void } = {}, settingsLoaded: () => void = () => undefined;
const place = (path: string) => Object.assign(win.location as object, { pathname: path, href: origin + path });
const win = { location: { origin, hostname: 'shop.example.invalid', href: `${origin}/categories/skincare`, pathname: '/categories/skincare', search: '' }, addEventListener: () => undefined, requestIdleCallback: (callback: () => void) => callback() } as Record<string, unknown>;
Object.assign(globalThis, { window: win, document: { readyState: 'complete', referrer: '', cookie: '_fbp=fb.1.2.3', head: { append: (script: { src: string }) => { scripts.push(script.src); } }, createElement: () => (tag = {}), querySelector: () => ({ addEventListener: (_: string, go: () => void) => { settingsLoaded = go; } }) } });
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
  assert.deepEqual(names(), [], 'nothing is handed over before the script and its settings have loaded');
  tag.onload!(); assert.deepEqual(names(), []); settingsLoaded();
  assert.deepEqual(names(), ['PageView'], 'the page the shopper accepted on');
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

test('the server-side block exists only with both switches on, permission, and no privacy signal', async () => {
  const { configureAnalytics, metaSignalForOrder } = await import('../apps/web/src/lib/analytics/client');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  configureAnalytics({ ...settings, metaServer: true }, 'full', 'granted');
  (globalThis as unknown as { document: { cookie: string } }).document.cookie = '_fbp=fb.1.2.3'; // the pixel sets this once it runs
  const block = metaSignalForOrder()!;
  assert.match(block.eventId, uuid); assert.equal(block.fbp, 'fb.1.2.3'); assert.equal(block.fbc, undefined);
  assert.notEqual(metaSignalForOrder()!.eventId, block.eventId, 'each order gets its own ID');
  configureAnalytics(settings, 'full', 'granted');
  assert.equal(metaSignalForOrder(), undefined, 'the server switch is off');
  configureAnalytics({ ...settings, metaServer: true }, 'anonymous', 'off');
  assert.equal(metaSignalForOrder(), undefined, 'no permission');
  configureAnalytics({ ...settings, metaServer: true, meta: undefined }, 'full', 'granted');
  assert.equal(metaSignalForOrder(), undefined, 'no pixel');
  configureAnalytics({ ...settings, metaServer: true }, 'full', 'granted');
  Object.defineProperty(globalThis, 'navigator', { value: { globalPrivacyControl: true }, configurable: true });
  assert.equal(metaSignalForOrder(), undefined, 'privacy signal');
});

const product = { product_id: 'a'.repeat(24), catalog_id: 'PD0009', product_name: 'Booster Shot', product_category: 'Skincare', price_aed: 57 };
test('permission given on a product page counts that product once; a medicine page sends nothing and holds later events', async () => {
  const { configureAnalytics, track } = await import('../apps/web/src/lib/analytics/client');
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  configureAnalytics(settings, 'off', 'off');
  place('/products/booster-shot'); track('$pageview'); track('product_viewed', product);
  queue().length = 0;
  configureAnalytics(settings, 'full', 'granted'); configureAnalytics(settings, 'full', 'granted');
  assert.deepEqual(names(), ['PageView', 'ViewContent']);
  queue().length = 0;
  place('/products/a-medicine'); track('$pageview'); track('product_viewed', { ...product, product_otc: true }); track('product_added_to_cart', product);
  assert.deepEqual(names(), [], 'the pixel would read the medicine address');
  configureAnalytics(settings, 'off', 'off'); configureAnalytics(settings, 'full', 'granted');
  assert.deepEqual(names(), []);
  place('/products/a-medicine'); track('product_added_to_cart', product);
  place('/cart'); track('$pageview');
  assert.deepEqual(names(), ['AddToCart', 'PageView'], 'held until the address may be seen');
});
