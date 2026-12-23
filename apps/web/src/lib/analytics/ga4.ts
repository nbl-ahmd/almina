/** Google Analytics as a second destination of the same filtered events, never a second set of tracking calls.
 *  It receives shopping, search, campaign, checkout, removed-page and pharmacist-page events, page speed, faults and frustrated clicks.
 *  With permission it is ordinary GA4. Without it, and only when the owner turns on advanced consent mode, Google gets consent
 *  mode's cookieless pings: no cookies, and the same reduced events anonymous counting sends (no product names or search words).
 *  The property's Enhanced Measurement must stay off: it reads the page itself. */
import { safeReferrer, safeUrl, sanitizeCapture, withoutPermission, withoutProductAddress } from './policy';

type Properties = Record<string, unknown>;
export type Ga4Event = { name: string; params: Properties };

function item(properties: Properties) {
  const { product_id: id, product_name: name, product_category: category, product_brand: brand, price_aed: price, quantity } = properties;
  if (!id) return undefined;
  return { item_id: id, item_name: name, item_category: category, ...(brand ? { item_brand: brand } : {}), price, quantity: quantity ?? 1 };
}

/** What kind of page, for reports that group pages. The address itself is already cleaned. */
function pageType(path: unknown) {
  if (typeof path !== 'string') return undefined;
  const first = path.split('/').filter(Boolean).find(part => part !== 'ar');
  return first ? first.replace(/[^a-z-]/g, '').slice(0, 30) || 'other' : 'home';
}

function shopping(name: string, properties: Properties): Ga4Event {
  const product = item(properties);
  if (!product) return { name, params: {} };
  return { name, params: { currency: 'AED', value: Number(product.price) * Number(product.quantity), items: [product] } };
}

/** `properties` must already have passed `sanitizeCapture`. `null` means Google does not receive this event. */
export function ga4Event(event: string, properties: Properties): Ga4Event | null {
  switch (event) {
    case '$pageview': return { name: 'page_view', params: { ...(properties.locale ? { language: properties.locale } : {}), ...(pageType(properties.$pathname) ? { page_type: pageType(properties.$pathname) } : {}) } };
    case 'product_viewed': return shopping('view_item', properties);
    case 'product_added_to_cart': return shopping('add_to_cart', properties);
    case 'cart_viewed': return { name: 'view_cart', params: { currency: 'AED', value: properties.value_aed, item_count: properties.item_count } };
    case 'product_removed_from_cart': return shopping('remove_from_cart', properties);
    case 'checkout_started': return { name: 'begin_checkout', params: {} };
    case 'checkout_reviewed': return { name: 'add_payment_info', params: { payment_type: properties.payment_method } };
    case 'customer_signed_in': return { name: 'login', params: { method: properties.sign_in_method } };
    case 'product_saved': return shopping('add_to_wishlist', properties);
    // The transaction ID is a random one per order, so Google counts a repeated sale once; the order number stays on the device.
    case 'checkout_confirmed': return properties.test_payment ? null
      : { name: 'purchase', params: { currency: 'AED', value: properties.value_aed, payment_type: properties.payment_method, ...(properties.purchase_id ? { transaction_id: properties.purchase_id } : {}) } };
    // Words that were withheld still count as a search.
    case 'search_performed': return properties.search_term ? { name: 'search', params: { search_term: properties.search_term } } : { name: 'site_search', params: {} };
    case 'search_result_clicked': { const clicked = shopping('select_item', properties); const items = clicked.params.items as Properties[] | undefined;
      return items && properties.position ? { ...clicked, params: { ...clicked.params, items: [{ ...items[0], index: properties.position }] } } : clicked; }
    case 'campaign_viewed': return { name: 'view_promotion', params: { promotion_id: properties.campaign } };
    case 'campaign_clicked': return { name: 'select_promotion', params: { promotion_id: properties.campaign } };
    case 'checkout_failed': return { name: 'checkout_failed', params: { error_code: properties.error_code } };
    case 'contact_clicked': return { name: 'generate_lead', params: { method: properties.channel, ...(properties.contact_source ? { lead_source: properties.contact_source } : {}),
      ...(properties.missing_term ? { item_name: properties.missing_term } : {}), ...(properties.assisted ? { pharmacist_assisted: true } : {}) } };
    // Removed pages and pharmacist pages: which names bring visitors, and how many of them ask the pharmacist.
    case 'not_found_viewed': return { name: 'page_not_found', params: { section: properties.missing_section, ...(properties.missing_term ? { item_name: properties.missing_term } : {}), pharmacist_assisted: Boolean(properties.assisted) } };
    case 'assist_page_viewed': return { name: 'view_pharmacist_page', params: { section: properties.missing_section, ...(properties.missing_term ? { item_name: properties.missing_term } : {}) } };
    // Diagnostics Google can chart next to traffic: page speed, faults, and frustrated clicks.
    case '$web_vitals': { const key = Object.keys(properties).find(name => /^\$web_vitals_[A-Z]+_value$/.test(name));
      return key ? { name: 'web_vitals', params: { metric_name: key.split('_')[2], metric_value: properties[key] } } : null; }
    case '$exception': { const first = Array.isArray(properties.$exception_list) ? properties.$exception_list[0] as { type?: unknown; value?: unknown } | undefined : undefined;
      return { name: 'exception', params: { description: `${String(first?.type ?? 'Error')}: ${String(first?.value ?? '')}`.slice(0, 100), fatal: false } }; }
    case 'client_error': return { name: 'exception', params: { description: String(properties.error_code ?? 'client_error').slice(0, 100), fatal: false } };
    case '$rageclick': return { name: 'rage_click', params: {} };
    case '$dead_click': return { name: 'dead_click', params: {} };
    default: return null;
  }
}

/** Replaces everything gtag would otherwise read from the page: its address, title (it can name a medicine) and referrer. */
export function ga4Page(properties: Properties, referrer: string, origin: string) {
  return { page_location: safeUrl(properties.$current_url) ?? `${origin}/other`,
    page_title: typeof properties.$pathname === 'string' ? properties.$pathname : '/other',
    page_referrer: safeReferrer(referrer, origin) ?? '' };
}

type Tagged = Window & { dataLayer?: unknown[] } & Record<string, unknown>;
const denied = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
let loaded: string | undefined;
/** What Google was last told: storage granted, or cookieless pings only. */
let allowed = false;

// gtag.js reads the `arguments` object itself, so this cannot take a rest parameter.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function gtag(..._command: unknown[]) {
  // eslint-disable-next-line prefer-rest-params
  (window as unknown as Tagged).dataLayer!.push(arguments);
}

function load(id: string, page: ReturnType<typeof ga4Page>) {
  if (loaded) return;
  loaded = id;
  (window as unknown as Tagged).dataLayer ??= [];
  // Everything starts denied, before the tag is configured or its script runs; permission is granted by an update.
  gtag('consent', 'default', denied);
  // Ad click identifiers are removed from what Google receives while advertising storage is denied (always, here).
  gtag('set', 'ads_data_redaction', true);
  gtag('js', new Date());
  gtag('set', page);
  gtag('config', id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  // The commands above are queued in dataLayer, so nothing is lost by fetching the 190 KB library later: it replays them when it arrives.
  // Fetching it during first load only competed with the page's own scripts and its main picture on a slow phone connection.
  const inject = () => {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.append(script);
  };
  const afterLoad = () => { if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(inject, { timeout: 3000 }); else setTimeout(inject, 1500); };
  if (document.readyState === 'complete') afterLoad(); else window.addEventListener('load', afterLoad, { once: true });
}

/** `granted`: the shopper gave permission. Otherwise the event goes as a cookieless ping, reduced as anonymous counting is. */
export function sendGa4(id: string, event: string, properties: Properties, granted: boolean) {
  const origin = window.location.origin;
  const sanitized = sanitizeCapture({ event, properties }, origin);
  const safe = granted ? sanitized : withoutPermission(sanitized);
  const mapped = safe && ga4Event(event, safe.properties);
  if (!safe || !mapped) return;
  // The tag is told the previous page too; without permission that address is reduced like the others.
  const page = ga4Page(safe.properties, granted ? document.referrer : withoutProductAddress(document.referrer), origin);
  load(id, page);
  (window as unknown as Tagged)[`ga-disable-${id}`] = false;
  if (granted) grantGa4();
  if (!granted && allowed) denyGa4();
  gtag('set', page);
  gtag('event', mapped.name, mapped.params);
}

function removeCookies() {
  const labels = window.location.hostname.split('.');
  const domains = ['', ...labels.map((_, index) => `; domain=.${labels.slice(index).join('.')}`)];
  for (const name of document.cookie.split(';').map(part => part.trim().split('=')[0]!)) {
    if (name === '_ga' || name.startsWith('_ga_')) for (const domain of domains) document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
  }
}

/** Permission given: the tag is told at once, not with the shopper's next action. */
export function grantGa4() {
  if (loaded && !allowed) { allowed = true; gtag('consent', 'update', { analytics_storage: 'granted' }); }
}

/** Permission withdrawn under advanced consent mode: back to cookieless pings, and what the tag stored is removed. */
export function denyGa4() {
  if (loaded && allowed) gtag('consent', 'update', { analytics_storage: 'denied' });
  allowed = false;
  removeCookies();
}

/** Nothing may reach Google (basic mode without permission, or a privacy signal): stop the tag and remove what it stored. */
export function stopGa4() {
  if (loaded) {
    allowed = false;
    (window as unknown as Tagged)[`ga-disable-${loaded}`] = true;
    gtag('consent', 'update', { analytics_storage: 'denied' });
  }
  removeCookies();
}
