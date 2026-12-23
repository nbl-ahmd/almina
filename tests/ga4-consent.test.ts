import assert from 'node:assert/strict';
import test from 'node:test';
import { googleMode, sanitizeCapture } from '../apps/web/src/lib/analytics/policy';
import { ga4Event } from '../apps/web/src/lib/analytics/ga4';
import { purchaseDetails, purchaseId } from '../apps/web/src/lib/analytics/purchase';
import { consentCopy } from '../apps/web/src/lib/analytics/copy';
import { readWebEnvironment } from '@almina/config/env';

const origin = 'https://shop.example.invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const memory = () => { const items = new Map<string, string>(); return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), items }; };

test('Google gets cookieless pings without permission only in advanced mode, and nothing under a privacy signal', () => {
  assert.equal(googleMode('allowed', false, false), 'granted');
  assert.equal(googleMode('allowed', false, true), 'granted');
  for (const choice of ['unset', 'declined'] as const) {
    assert.equal(googleMode(choice, false, false), 'off', 'basic mode sends nothing without permission');
    assert.equal(googleMode(choice, false, true), 'denied', 'advanced mode sends cookieless pings');
  }
  for (const choice of ['allowed', 'unset', 'declined'] as const) assert.equal(googleMode(choice, true, true), 'off', 'GPC or Do Not Track stops Google');
});

test('consent mode defaults to basic, and a mistyped value keeps it basic', () => {
  assert.equal(readWebEnvironment({}).GA4_CONSENT_MODE, 'basic');
  assert.equal(readWebEnvironment({ GA4_CONSENT_MODE: 'advanced' }).GA4_CONSENT_MODE, 'advanced');
  assert.equal(readWebEnvironment({ GA4_CONSENT_MODE: 'Advanced ' }).GA4_CONSENT_MODE, 'basic');
});

test('a purchase ID is random, stable for one order on this device, and never the order number', () => {
  const storage = memory();
  const first = purchaseId('ALM-000123', storage);
  assert.match(first, uuid);
  assert.ok(!first.includes('ALM') && !first.includes('000123'), 'carries nothing of the order number');
  assert.equal(purchaseId('ALM-000123', storage), first, 'the same order reports the same ID again');
  assert.notEqual(purchaseId('ALM-000124', storage), first, 'another order gets another ID');
  for (let order = 0; order < 30; order++) purchaseId(`ALM-${order}`, storage);
  assert.equal(JSON.parse(storage.items.get('almina.analytics.purchase-ids')!).length, 20, 'only the newest 20 are remembered');
  const broken = memory(); broken.setItem('almina.analytics.purchase-ids', '{not json');
  assert.match(purchaseId('ALM-1', broken), uuid, 'unreadable memory starts again');
  assert.match(purchaseId('ALM-1', undefined), uuid, 'no storage still reports');
});

test('the purchase ID reaches Google as the transaction ID; anything else in that field is dropped', () => {
  const details = purchaseDetails({ totalMinor: 4000, lines: [{ quantity: 2 }] }, 'cash', 'ALM-9');
  assert.match(String(details.purchase_id), uuid);
  const safe = sanitizeCapture({ event: 'checkout_confirmed', properties: details }, origin)!;
  assert.deepEqual(ga4Event('checkout_confirmed', safe.properties), { name: 'purchase', params: { currency: 'AED', value: 40, payment_type: 'cash', transaction_id: details.purchase_id } });
  const forged = sanitizeCapture({ event: 'checkout_confirmed', properties: { value_aed: 40, purchase_id: 'ALM-9' } }, origin)!;
  assert.equal(forged.properties.purchase_id, undefined, 'an order number cannot pass as a purchase ID');
  assert.equal(ga4Event('checkout_confirmed', { ...safe.properties, test_payment: true }), null, 'test payments are never sales');
  assert.deepEqual(purchaseDetails({ totalMinor: 4000, lines: [{ quantity: 2 }] }, 'cash'), { value_aed: 40, item_count: 2, payment_method: 'cash' });
});

test('the cookie popup says what happens on refusal when Google gets cookieless pings', () => {
  assert.equal(consentCopy('en', false, false, false).anonymous, '');
  assert.match(consentCopy('en', false, false, true).anonymous, /storing nothing on your device/);
  assert.notEqual(consentCopy('ar', false, false, true).anonymous, '');
});

// A minimal browser: gtag only writes to `dataLayer`, cookies and one script element.
type Fake = { dataLayer: IArguments[]; cookies: Map<string, string>; scripts: number };
function fakeBrowser(): Fake {
  const fake: Fake = { dataLayer: [], cookies: new Map([['_ga', '1'], ['_ga_TEST', '2'], ['cart', '3']]), scripts: 0 };
  const win = { location: { origin, hostname: 'shop.example.invalid', href: `${origin}/products/panadol--PD1`, pathname: '/products/panadol--PD1' },
    addEventListener: () => undefined, requestIdleCallback: (callback: () => void) => callback() } as Record<string, unknown>;
  Object.defineProperty(win, 'dataLayer', { get: () => fake.dataLayer, set: (value: IArguments[]) => { fake.dataLayer = value; }, configurable: true });
  Object.assign(globalThis, {
    window: win,
    document: {
      readyState: 'complete', referrer: `${origin}/products/panadol--PD1`, head: { append: () => { fake.scripts++; } }, createElement: () => ({}),
      get cookie() { return [...fake.cookies].map(([name, value]) => `${name}=${value}`).join('; '); },
      set cookie(value: string) { const [pair] = value.split(';'); const [name] = pair!.split('='); if (/Max-Age=0/.test(value)) fake.cookies.delete(name!.trim()); },
    },
  });
  return fake;
}
const commands = (fake: Fake) => fake.dataLayer.map(entry => Array.from(entry));
const consent = (fake: Fake) => commands(fake).filter(([kind]) => kind === 'consent');

test('the Google tag starts with everything denied, sends reduced pings, and is granted only with permission', async () => {
  const fake = fakeBrowser();
  const { sendGa4, denyGa4, stopGa4 } = await import('../apps/web/src/lib/analytics/ga4');
  const medicine = { product_id: 'a'.repeat(24), product_name: 'Panadol', product_category: 'Pain Relief', price_aed: 12, product_otc: true, $current_url: `${origin}/products/panadol--PD1`, $pathname: '/products/panadol--PD1' };

  sendGa4('G-TEST1234', 'product_viewed', medicine, false);
  assert.deepEqual(commands(fake)[0], ['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' }], 'consent default comes first, all denied');
  assert.deepEqual(commands(fake)[1], ['set', 'ads_data_redaction', true]);
  assert.ok(commands(fake).findIndex(([kind]) => kind === 'config') > 0, 'configured after the consent default');
  assert.equal(consent(fake).length, 1, 'no update to granted without permission');
  const ping = commands(fake).at(-1)!;
  assert.equal(ping[0], 'event'); assert.equal(ping[1], 'view_item');
  assert.ok(!JSON.stringify(commands(fake)).toLowerCase().includes('panadol'), 'medicine names are left out of pings, page addresses included');
  assert.equal(fake.scripts, 1);

  sendGa4('G-TEST1234', 'product_viewed', medicine, true);
  assert.deepEqual(consent(fake).at(-1), ['consent', 'update', { analytics_storage: 'granted' }]);
  assert.ok(JSON.stringify(commands(fake).at(-1)).includes('Panadol'), 'with permission the product is named');
  assert.equal(fake.scripts, 1, 'the tag loads once');

  denyGa4();
  assert.deepEqual(consent(fake).at(-1), ['consent', 'update', { analytics_storage: 'denied' }]);
  assert.ok(!fake.cookies.has('_ga') && !fake.cookies.has('_ga_TEST') && fake.cookies.has('cart'), 'Google cookies removed, others kept');
  assert.notEqual((globalThis as unknown as { window: Record<string, unknown> }).window['ga-disable-G-TEST1234'], true, 'pings continue after a refusal');
  const before = commands(fake).length;
  sendGa4('G-TEST1234', '$pageview', { $current_url: `${origin}/`, $pathname: '/' }, false);
  assert.equal(commands(fake).at(-1)![1], 'page_view'); assert.ok(commands(fake).length > before);
  assert.equal(consent(fake).filter(([, , value]) => (value as Record<string, string>).analytics_storage === 'granted').length, 1, 'a ping never grants storage');

  stopGa4();
  assert.equal((globalThis as unknown as { window: Record<string, unknown> }).window['ga-disable-G-TEST1234'], true, 'off stops the tag');
});

test('the browser Purchase reuses the ID handed to the server, once, and ignores a malformed one', () => {
  const store = new Map<string, string>(); const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const given = '12345678-1234-4234-8234-123456789abc';
  assert.equal(purchaseId('ALM-9', storage, given), given);
  assert.equal(purchaseId('ALM-9', storage, '87654321-4321-4234-8234-123456789abc'), given, 'the first stored ID wins');
  const other = purchaseId('ALM-10', storage, 'not-a-uuid');
  assert.notEqual(other, 'not-a-uuid'); assert.match(other, /^[0-9a-f-]{36}$/);
});

test('the cookie question names advertising exactly when the Meta Pixel is configured, in both languages', () => {
  for (const locale of ['en', 'ar'] as const) {
    const plain = consentCopy(locale, true), ads = consentCopy(locale, true, false, false, true);
    assert.equal(plain.ads, ''); assert.match(ads.ads, /Meta/);
    assert.notEqual(plain.short, ads.short); assert.notEqual(plain.analytics, ads.analytics);
    assert.match(ads.short, locale === 'en' ? /ads/ : /إعلانات/);
    assert.ok(ads.short.length <= 110, 'the popup stays compact; detail belongs under Customize');
  }
});
