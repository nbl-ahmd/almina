import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { arabicCount, itemCountText } from '../apps/web/src/lib/i18n';
import { consentCopy } from '../apps/web/src/lib/analytics/copy';
import { privacyLastUpdated, type PrivacyFlags } from '../apps/web/src/lib/policies';

// The pages are JSX and the test project has no JSX setting, so they are loaded by computed paths and typed here.
// The pages import their stylesheet, which Node cannot load. These tests read only the text.
registerHooks({ load: (url, context, next) => url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context) });
type PolicyContent = { title: string };
const base = '../apps/web/src/components/policies/';
async function load() {
  Object.assign(process.env, { NODE_ENV: 'production' });
  const [react, { renderToStaticMarkup }] = await Promise.all([import('react'), import('react-dom/server')]);
  // tsx compiles the pages with the classic JSX runtime here, which expects this name.
  Object.assign(globalThis, { React: react });
  const [shell, privacyEn, privacyAr, termsEn, termsAr, returnsEn, returnsAr, shippingEn, shippingAr] = await Promise.all(
    ['policy-document', 'privacy-en', 'privacy-ar', 'terms-en', 'terms-ar', 'returns-en', 'returns-ar', 'shipping-en', 'shipping-ar'].map(name => import(base + name) as Promise<Record<string, (input?: unknown) => PolicyContent>>));
  const render = (locale: 'en' | 'ar', content: PolicyContent) => renderToStaticMarkup(react.createElement(shell!.PolicyDocument as never, { locale, updated: privacyLastUpdated, content } as never));
  return { render, privacy: [privacyEn!.privacyEnglish!, privacyAr!.privacyArabic!], terms: [termsEn!.termsEnglish!, termsAr!.termsArabic!], returns: [returnsEn!.returnsEnglish!, returnsAr!.returnsArabic!], shipping: [shippingEn!.shippingEnglish!, shippingAr!.shippingArabic!] } as const;
}
/** The parts two translations must share: headings, paragraphs, list items, table rows, ids and links, in order. */
const outline = (html: string) => ({
  tags: ['h1', 'h2', 'p', 'li', 'strong', 'tr'].map(tag => `${tag}:${html.split(new RegExp(`<${tag}[ >]`)).length - 1}`),
  ids: [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]), links: [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
});
const words = (html: string) => html.replace(/<[^>]+>/g, ' ');
const policy = { currency: 'AED', minimumOrderMinor: 2000, vatMode: 'inclusive', vatRateBps: 500, delivery: [{ emirate: 'Ras al-Khaimah', feeMinor: 0, freeAboveMinor: 5000 }, { emirate: 'Dubai', feeMinor: 2100 }], areaFees: [{ areaId: 'rak-node-10899597969', feeMinor: 500 }] };

test('the Arabic privacy policy follows the English one under every combination of switches', async () => {
  const { render, privacy: [english, arabic] } = await load();
  const names = ['analytics', 'cookieless', 'google', 'orderSource', 'usageReports', 'metaPixel', 'metaServer'] as const;
  const seen = new Set<string>();
  for (let mask = 0; mask < 2 ** names.length; mask += 1) for (const consentMode of ['basic', 'advanced']) {
    const on = Object.fromEntries(names.map((name, index) => [name, Boolean(mask & 1 << index)])) as Omit<PrivacyFlags, 'consentMode' | 'preferences'>;
    const flags: PrivacyFlags = { ...on, consentMode, preferences: on.analytics || on.orderSource || on.usageReports };
    const [en, ar] = [render('en', english!(flags)), render('ar', arabic!(flags))];
    assert.deepEqual(outline(ar), outline(en), JSON.stringify(flags));
    // Providers are named in one language exactly when they are named in the other.
    for (const provider of ['PostHog', 'Google Analytics', 'Meta', 'Stripe', 'Do Not Track']) assert.equal(ar.includes(provider), en.includes(provider), `${provider} ${JSON.stringify(flags)}`);
    // Each English variant must have its own Arabic variant, so no switch changes one language only.
    seen.add(`${en}\u0000${ar}`);
  }
  assert.equal(new Set([...seen].map(pair => pair.split('\u0000')[0])).size, new Set([...seen].map(pair => pair.split('\u0000')[1])).size);
  assert.equal(new Set([...seen].map(pair => pair.split('\u0000')[0])).size, seen.size);
});

test('the Arabic privacy policy names the consent controls exactly as shoppers see them', async () => {
  const { render, privacy: [, arabic] } = await load();
  const text = words(render('ar', arabic!({ analytics: true, cookieless: true, google: true, consentMode: 'advanced', orderSource: true, usageReports: true, metaPixel: true, metaServer: true, preferences: true })));
  const copy = consentCopy('ar', true, true, true, true);
  assert.ok(text.includes(`«${copy.analytics}»`)); assert.ok(text.includes(`«${copy.settings}»`));
});

test('terms, returns and delivery policies say the same things in both languages', async () => {
  const { render, terms, returns, shipping } = await load();
  for (const [[english, arabic], input] of [[terms, undefined], [returns, undefined], [shipping, policy], [shipping, null], [shipping, { ...policy, vatMode: 'exclusive' }]] as const) {
    const [en, ar] = [render('en', english!(input)), render('ar', arabic!(input))];
    assert.deepEqual(outline(ar), outline(en));
    // Every amount and percentage survives translation.
    assert.deepEqual((words(ar).match(/AED \d+\.\d\d|\d+%/g) ?? []).sort(), (words(en).match(/AED \d+\.\d\d|\d+%/g) ?? []).sort());
  }
  const table = words(render('ar', shipping[1]!(policy)));
  assert.match(table, /رأس الخيمة/); assert.match(table, /دبي/); assert.doesNotMatch(table, /Dubai|Khaimah/);
  // Ras Al Khaimah delivery costs nothing, and says so instead of "AED 0.00" beside "Not available".
  const english = words(render('en', shipping[0]!(policy)));
  assert.match(english, /Free\s*On every order/); assert.match(table, /مجاني\s*على كل الطلبات/); assert.doesNotMatch(english + table, /AED 0\.00/);
});

test('phone numbers and email addresses keep their direction in Arabic', async () => {
  const { render, returns: [, arabic] } = await load();
  assert.match(render('ar', arabic!()), /<a href="tel:\+971504825007" dir="ltr"/); assert.match(render('ar', arabic!()), /<a href="mailto:[^"]+" dir="ltr"/);
});

test('Arabic counts use the plural only from three to ten', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 30, 100].map(count => arabicCount(count, 'product')), ['منتج واحد', 'منتجان', '3 منتجات', '10 منتجات', '11 منتجاً', '30 منتجاً', '100 منتج']);
  assert.equal(arabicCount(7, 'day'), '7 أيام'); assert.equal(arabicCount(5, 'workday'), '5 أيام عمل'); assert.equal(arabicCount(1, 'workday'), 'يوم عمل واحد');
  assert.equal(itemCountText('en', 2), '2 items');
});
