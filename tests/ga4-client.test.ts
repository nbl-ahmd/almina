import assert from 'node:assert/strict';
import test from 'node:test';

// The routing between PostHog and Google, with PostHog left off so only the Google tag is exercised.
const origin = 'https://shop.example.invalid';
const dataLayer: IArguments[] = [];
const win = { location: { origin, hostname: 'shop.example.invalid', href: `${origin}/`, pathname: '/' }, addEventListener: () => undefined, requestIdleCallback: (callback: () => void) => callback() } as Record<string, unknown>;
Object.defineProperty(win, 'dataLayer', { get: () => dataLayer, set: () => undefined, configurable: true });
Object.assign(globalThis, { window: win, document: { readyState: 'complete', referrer: '', cookie: '', head: { append: () => undefined }, createElement: () => ({}) } });
const pageViews = () => dataLayer.map(entry => Array.from(entry)).filter(([kind, name]) => kind === 'event' && name === 'page_view').length;
const settings = { key: `phc_${'a'.repeat(40)}`, host: 'https://eu.i.posthog.com', cookieless: false, ga4: 'G-TEST1234', ga4Advanced: true };

test('a page already pinged is not counted again when permission arrives; a page Google never saw is', async () => {
  const { configureAnalytics, track } = await import('../apps/web/src/lib/analytics/client');
  configureAnalytics(settings, 'off', 'denied');
  track('$pageview');
  assert.equal(pageViews(), 1, 'the cookieless ping counts the page');
  configureAnalytics(settings, 'off', 'granted');
  assert.equal(pageViews(), 1, 'permission after a ping does not count the page twice');
  configureAnalytics(settings, 'off', 'off');
  configureAnalytics(settings, 'off', 'granted');
  assert.equal(pageViews(), 2, 'permission on a page Google was not measuring counts it');
  configureAnalytics({ ...settings, ga4Advanced: false }, 'off');
  track('$pageview');
  assert.equal(pageViews(), 2, 'basic mode without permission sends Google nothing');
});
