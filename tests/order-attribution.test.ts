import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutInputSchema, campaignTag, growthMetricsResponseSchema, marketingAttribution, referringDomain } from '../packages/contracts/src';
import { readWebEnvironment } from '../packages/config/src/env';
import { metaSignalPermitted, orderSourcePermitted, sendCheckout } from '../apps/web/src/lib/attribution/gateway';
import { chooseOrderSource, landingSource, orderSource, orderSourceAllowed, orderSourceConsentKey, orderSourceKey, rememberLanding, syncOrderSource } from '../apps/web/src/lib/attribution/order-source';
import { consentKey } from '../apps/web/src/lib/telemetry/reporter';

const shop = 'https://www.alminapharmacy.com/';
const intent = { idempotencyKey: '1b4e28ba-2fa1-4d2e-9a2b-0d8f6a1c9e11', items: [{ productId: 'a'.repeat(24), quantity: 1 }],
  customer: { name: 'Synthetic', mobile: '0501234567', email: 'synthetic@example.invalid', emirate: 'Ras al-Khaimah', city: 'City', address: 'Address', payment: 'cash' } };

test('only short campaign tags pass, lowercased', () => {
  assert.equal(campaignTag(' Winter_Care+2026 '), 'winter_care+2026');
  for (const value of ['', '   ', 'a@b.com', '0501234567', 'call 97150000000', 'x'.repeat(101), 'عرض', 'a/b', 'a?b=c', 5, null, undefined, {}]) assert.equal(campaignTag(value), undefined, String(value));
});

test('a referrer is reduced to a plain domain name', () => {
  assert.equal(referringDomain('WWW.Google.com'), 'google.com');
  assert.equal(referringDomain('l.instagram.com'), 'l.instagram.com');
  assert.equal(referringDomain('xn--mgbh0fb.xn--mgberp4a5d4ar'), 'xn--mgbh0fb.xn--mgberp4a5d4ar');
  for (const value of ['localhost', '10.0.0.1', '[::1]', 'google.com/search', 'google.com:443', 'user@google.com', 'https://google.com', '-a.com', 'a..com', `${'a'.repeat(250)}.com`, '0501234567.example.com', 7]) assert.equal(referringDomain(value), undefined, String(value));
});

test('attribution keeps four fields and never refuses a checkout', () => {
  assert.deepEqual(marketingAttribution({ source: 'google', medium: 'cpc', campaign: 'brand', referrerDomain: 'google.com', term: 'x', content: 'y', url: shop }),
    { source: 'google', medium: 'cpc', campaign: 'brand', referrerDomain: 'google.com' });
  for (const value of [undefined, null, 'x', 1, [], {}, { source: 'a@b.com' }]) {
    const parsed = checkoutInputSchema.safeParse({ ...intent, marketingAttribution: value });
    assert.equal(parsed.success, true, JSON.stringify(value));
    assert.equal(parsed.data!.marketingAttribution, undefined);
    assert.equal(JSON.stringify(parsed.data).includes('marketingAttribution'), false);
  }
  assert.equal(checkoutInputSchema.safeParse(intent).success, true);
  // Re-parsing a saved retry intent keeps the same value.
  const once = checkoutInputSchema.parse({ ...intent, marketingAttribution: { source: 'Google' } });
  assert.deepEqual(checkoutInputSchema.parse(once), once);
  assert.equal(checkoutInputSchema.safeParse({ ...intent, utm_source: 'google' }).success, false);
});

test('a landing source comes from tags and another site, never from this shop or a payment return', () => {
  assert.deepEqual(landingSource(`${shop}products?utm_source=Google&utm_medium=cpc&utm_campaign=brand&utm_term=private&gclid=abc`, 'https://www.google.com/search?q=private'),
    { source: 'google', medium: 'cpc', campaign: 'brand', referrerDomain: 'google.com' });
  assert.deepEqual(landingSource(shop, 'https://l.instagram.com/'), { referrerDomain: 'l.instagram.com' });
  for (const referrer of ['', 'https://alminapharmacy.com/cart', 'https://checkout.stripe.com/c/pay/x', 'https://accounts.google.com/', 'android-app://com.google.android.gm', 'not a url']) {
    assert.equal(landingSource(shop, referrer), undefined, referrer);
  }
  assert.equal(landingSource(`${shop}?utm_source=someone%40example.invalid`, ''), undefined);
});

function memory() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
}

test('the browser stores and sends a source only with both permissions and no privacy signal', context => {
  const local = memory(), session = memory(), browser: { doNotTrack: string | null; globalPrivacyControl?: boolean } = { doNotTrack: null };
  const replaced = { localStorage: local, sessionStorage: session, navigator: browser };
  const original = Object.fromEntries(Object.keys(replaced).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(replaced)) Object.defineProperty(globalThis, key, { value, configurable: true });
  context.after(() => { for (const [key, descriptor] of Object.entries(original)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } });
  const tagged = `${shop}?utm_source=google`;

  rememberLanding(tagged, '');
  assert.equal(session.values.size, 0, 'nothing is stored before permission');
  assert.equal(orderSource(), undefined);

  local.setItem(consentKey, 'allowed');
  syncOrderSource();
  assert.equal(orderSourceAllowed(), false, 'the earlier usage permission does not cover orders');
  assert.equal(session.values.size, 0);

  chooseOrderSource(true);
  assert.deepEqual(orderSource(), { source: 'google' }, 'the arrival held in memory is stored once allowed');
  rememberLanding(shop, '');
  assert.deepEqual(orderSource(), { source: 'google' }, 'a direct reload keeps the source');
  rememberLanding(`${shop}?utm_source=newsletter`, '');
  assert.deepEqual(orderSource(), { source: 'newsletter' }, 'the latest tagged arrival wins');

  for (const signal of ['dnt', 'gpc'] as const) {
    if (signal === 'dnt') browser.doNotTrack = '1'; else browser.globalPrivacyControl = true;
    assert.equal(orderSource(), undefined, signal);
    assert.equal(session.values.size, 0, signal);
    rememberLanding(tagged, '');
    assert.equal(session.values.size, 0, signal);
    browser.doNotTrack = null; delete browser.globalPrivacyControl;
    rememberLanding(tagged, '');
  }

  local.setItem(consentKey, 'declined');
  syncOrderSource();
  assert.equal(session.values.size, 0, 'withdrawal removes the stored source');
  local.setItem(consentKey, 'allowed');
  rememberLanding(tagged, '');
  chooseOrderSource(false);
  assert.equal(local.values.has(orderSourceConsentKey), false);
  assert.equal(session.values.size, 0);

  chooseOrderSource(true);
  assert.deepEqual(orderSource(), { source: 'google' }, 'allowing again on the same page restores its arrival');
  rememberLanding(tagged, '');
  session.setItem(orderSourceKey, JSON.stringify({ expires: Date.now() - 1, source: { source: 'google' } }));
  assert.equal(orderSource(), undefined, 'expired');
  for (const corrupt of ['{', 'null', '"x"', JSON.stringify({ expires: Date.now() + 1000, source: { source: 'a@b.com' } })]) {
    session.setItem(orderSourceKey, corrupt);
    assert.equal(orderSource(), undefined, corrupt);
  }
});

test('the gateway forwards a source only when enabled, permitted and unsignalled', () => {
  const headers = (extra: Record<string, string> = {}) => new Headers({ 'x-order-source-consent': '1', ...extra });
  assert.equal(orderSourcePermitted(headers(), true), true);
  assert.equal(orderSourcePermitted(headers(), false), false);
  assert.equal(orderSourcePermitted(new Headers(), true), false);
  assert.equal(orderSourcePermitted(new Headers({ 'x-search-consent': '1' }), true), false);
  assert.equal(orderSourcePermitted(headers({ 'sec-gpc': '1' }), true), false);
  assert.equal(orderSourcePermitted(headers({ dnt: '1' }), true), false);
});

test('an API that refuses the field receives the same order without it', async () => {
  const order = { ...intent, marketingAttribution: { source: 'google' } };
  for (const [statuses, calls] of [[[201], 1], [[400, 201], 2], [[400, 400], 2], [[409], 1], [[500], 1], [[503], 1]] as const) {
    const sent: object[] = [];
    const response = await sendCheckout(order, async data => { sent.push(data); return new Response('{}', { status: statuses[sent.length - 1]! }); });
    assert.equal(sent.length, calls, statuses.join());
    assert.equal(response.status, statuses.at(-1));
    assert.deepEqual(sent[0], order);
    if (calls === 2) assert.deepEqual(sent[1], intent);
  }
  let count = 0;
  await sendCheckout(intent, async () => { count++; return new Response('{}', { status: 400 }); });
  assert.equal(count, 1);
  await assert.rejects(sendCheckout(order, async () => { throw new Error('timeout'); }), /timeout/);
});

test('recording is off unless switched on, and an older report response still parses', () => {
  const base = { APP_ENV: 'development', API_ORIGIN: 'http://127.0.0.1:4000' };
  assert.equal(readWebEnvironment(base).ORDER_ATTRIBUTION_ENABLED, false);
  assert.equal(readWebEnvironment({ ...base, ORDER_ATTRIBUTION_ENABLED: 'true' }).ORDER_ATTRIBUTION_ENABLED, true);
  assert.equal(growthMetricsResponseSchema.shape.orderSources.safeParse(undefined).success, true);
});

test('the Meta block is forwarded only with the switch on and no privacy signal, and an older API gets the order without it', async () => {
  assert.equal(metaSignalPermitted(new Headers(), true), true);
  assert.equal(metaSignalPermitted(new Headers(), false), false);
  assert.equal(metaSignalPermitted(new Headers({ 'sec-gpc': '1' }), true), false);
  assert.equal(metaSignalPermitted(new Headers({ dnt: '1' }), true), false);
  const order = { ...intent, metaSignal: { eventId: 'x' }, marketingAttribution: { source: 'google' } };
  const sent: object[] = [];
  const response = await sendCheckout(order, async data => { sent.push(data); return new Response('{}', { status: sent.length === 1 ? 400 : 201 }); });
  assert.equal(response.status, 201); assert.deepEqual(sent[1], intent);
});
