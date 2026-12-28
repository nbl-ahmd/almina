/** What may leave the shop for the analytics provider. Pure, so every rule is testable without a browser or SDK.
 *  The sanitizer denies by default: a property or event that is not listed here is never sent. */
import { validCampaignTag as campaignTag } from '@almina/contracts/marketing-attribution';

export type AnalyticsConfig = { key: string; host: string; cookieless: boolean; ga4?: string | undefined; ga4Advanced?: boolean | undefined; meta?: string | undefined; metaServer?: boolean | undefined };
/** What Google may receive: `granted` with permission; `denied` is consent mode's cookieless ping (no cookies, no names);
 *  `off` sends nothing. */
export type GoogleMode = 'granted' | 'denied' | 'off';
export type AnalyticsMode = 'full' | 'anonymous' | 'off';

/** PostHog serves a project's settings (replay on or off, sampling, triggers) from a separate assets host:
 *  https://eu.i.posthog.com reads them from https://eu-assets.i.posthog.com. The page policy must allow both. */
export function analyticsAssetsOrigin(host: string): string | undefined {
  const match = /^https:\/\/(us|eu)\.i\.posthog\.com\/?$/.exec(host);
  return match ? `https://${match[1]}-assets.i.posthog.com` : undefined;
}

/** `full` needs permission. `anonymous` stores nothing on the device and needs the owner to switch cookieless counting on. */
export function analyticsMode(choice: 'allowed' | 'declined' | 'unset', blocked: boolean, cookieless: boolean): AnalyticsMode {
  if (blocked) return 'off';
  if (choice === 'allowed') return 'full';
  return cookieless ? 'anonymous' : 'off';
}

/** A privacy signal (GPC or Do Not Track) sends Google nothing. Without permission, `advanced` sends cookieless pings; basic sends nothing. */
export function googleMode(choice: 'allowed' | 'declined' | 'unset', blocked: boolean, advanced: boolean): GoogleMode {
  if (blocked) return 'off';
  if (choice === 'allowed') return 'granted';
  return advanced ? 'denied' : 'off';
}

const fixedPaths = new Set(['', 'products', 'categories', 'brands', 'offers', 'search', 'cart', 'checkout', 'checkout/stripe',
  'account', 'account/orders', 'saved', 'about', 'contact', 'privacy', 'returns', 'shipping', 'terms', 'map', 'ras-al-khaimah',
  'unsubscribe', 'health-guides', 'guides']);
const childPaths: Record<string, string> = { products: ':product', categories: ':category', brands: ':brand', offers: ':offer',
  collections: ':collection', shop: ':page', pages: ':page', routines: ':routine', 'health-guides': ':guide', guides: ':guide', sections: ':section' };

/** Catalogue addresses keep their name (owner decision, 6 Dec 2026: product, brand and category names are measured, so the pages
 *  that show them are named too). Order references, sign-in and account addresses stay page types, and so do tokens and
 *  anything unusual. `null` marks staff and wholesale screens, which are never measured. */
const slugOnly = /^[A-Za-z0-9\-_.~%]{1,200}$/;
const named = new Set(['products', 'categories', 'brands', 'offers', 'collections', 'shop', 'pages', 'routines', 'health-guides', 'guides']);
export function safePath(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  const first = parts[0] ?? '';
  if (first === 'admin' || first === 'wholesale') return null;
  if (first === 'ar') return parts.length === 3 && named.has(parts[1]!) && slugOnly.test(parts[2]!) ? `/${parts.join('/')}` : parts.length > 1 ? '/ar/:section/:page' : '/ar';
  const path = parts.join('/');
  if (fixedPaths.has(path)) return `/${path}`;
  if (parts.length === 2 && named.has(first) && slugOnly.test(parts[1]!)) return `/${first}/${parts[1]}`;
  if (parts.length === 2 && Object.hasOwn(childPaths, first)) return `/${first}/${childPaths[first]}`;
  if (parts.length === 3 && first === 'account' && parts[1] === 'orders') return '/account/orders/:order';
  return '/other';
}

/** `utm_term` is excluded because paid search fills it with the shopper's search words. */
const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const;

function parseUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' ? url : null; } catch { return null; }
}

export function safeUrl(value: unknown): string | undefined {
  const url = parseUrl(value);
  const path = url ? safePath(url.pathname) : null;
  if (!url || path === null) return undefined;
  const query = new URLSearchParams();
  for (const key of campaignKeys) { const tag = campaignTag(url.searchParams.get(key)); if (tag) query.set(key, tag); }
  return `${url.origin}${path}${query.size ? `?${query}` : ''}`;
}

/** Another site is reduced to its origin: its path can carry search words. */
export function safeReferrer(value: unknown, origin: string): string | undefined {
  if (value === '$direct') return value;
  const url = parseUrl(value);
  if (!url) return undefined;
  return url.origin === origin ? safeUrl(url.href) : `${url.origin}/`;
}
const domain = (value: unknown) => value === '$direct' || (typeof value === 'string' && /^[A-Za-z0-9.:-]{1,253}$/.test(value)) ? value : undefined;

const events = new Set(['$pageview', '$pageleave', '$web_vitals', 'product_viewed', 'product_added_to_cart', 'cart_updated',
  'checkout_reviewed', 'checkout_confirmed', 'checkout_failed', 'client_error', 'search_performed', 'search_matched',
  'campaign_viewed', 'campaign_clicked', 'contact_clicked', 'not_found_viewed', 'assist_page_viewed', '$exception', '$snapshot', '$rageclick', '$dead_click',
  'checkout_started', 'search_result_clicked', 'cart_viewed', 'product_removed_from_cart', 'customer_signed_in', 'product_saved',
  'checkout_signin_required', 'checkout_guest_continued', 'checkout_quote_shown', 'checkout_payment_step', 'review_survey_offered',
  'checkout_details_blocked', 'coupon_refused', 'reminder_requested', 'offers_choice']);

/** Set by the SDK: identifiers, device description and scroll depth. None carries page content. */
const sdkKeys = new Set(['token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$lib', '$lib_version', '$insert_id', '$time',
  '$browser', '$browser_version', '$browser_language', '$browser_language_prefix', '$os', '$os_version', '$device_type', '$raw_user_agent',
  '$screen_height', '$screen_width', '$viewport_height', '$viewport_width', '$host', '$timezone', '$timezone_offset', '$cookieless_mode',
  '$process_person_profile', '$is_identified', '$config_defaults', '$pageview_id', '$prev_pageview_id', '$prev_pageview_duration',
  ...['last', 'max'].flatMap(edge => ['scroll', 'content'].flatMap(kind => [`$prev_pageview_${edge}_${kind}`, `$prev_pageview_${edge}_${kind}_percentage`]))]);

const text = (limit: number) => (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= limit ? value : undefined;
const matching = (pattern: RegExp) => (value: unknown) => typeof value === 'string' && pattern.test(value) ? value : undefined;
const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
const flag = (value: unknown) => typeof value === 'boolean' ? value : undefined;
/** The shop's own event properties. */
const shopKeys: Record<string, (value: unknown) => unknown> = {
  product_id: matching(/^[a-fA-F0-9]{24}$/), product_name: text(200), product_category: text(100), product_brand: text(100),
  catalog_id: matching(/^[A-Za-z0-9_-]{1,80}$/), price_aed: amount, quantity: amount, value_aed: amount, item_count: amount, position: amount,
  payment_method: matching(/^[a-z_]{1,20}$/), error_code: matching(/^[A-Z_]{1,40}$/), campaign: matching(/^[a-z0-9-]{1,100}$/),
  channel: matching(/^(phone|whatsapp|email)$/),
  // Which checkout box stopped the shopper: its name from this list, never what was typed.
  // Whether the offers question was answered yes, by channel and by the screen that asked. Never who answered.
  offers_place: matching(/^(signup|checkout|order)$/), offers_email: flag, offers_whatsapp: flag,
  blocked_field: matching(/^(name|mobile|whatsapp|email|emirate|city|address|buildingname|coordinates)$/), reminder_kind: matching(/^(cart|restock|price-drop|replenishment)$/),
  // Where the shopper was stopped and the words of the address they came to (letters, digits and spaces, 60 at most): the owner sees which
  // dead links bring demand. Never the message, number or full address.
  contact_source: matching(/^(not_found|assisted_page|search_empty|out_of_stock)$/), missing_section: matching(/^(products|brands|categories|offers|other)$/),
  missing_term: matching(/^(?=.{1,60}$)[\p{L}\p{N}]+( [\p{L}\p{N}]+)*$/u), assisted: flag, locale: matching(/^(en|ar)$/),
  ...Object.fromEntries(['LCP', 'INP', 'CLS', 'FCP', 'TTFB'].map(name => [`$web_vitals_${name}_value`, amount])),
  // A random ID per order (see analytics/purchase.ts), never the order number: lets Google count a repeated sale once.
  // The link or site that brought the visit an order was placed in. Counted with the order's value, never saved with the order from here.
  order_source: campaignTag, order_medium: campaignTag, order_campaign: campaignTag, order_referrer: domain,
  purchase_id: matching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  delivery_fee_aed: amount, free_delivery: flag, has_pin: flag, delivery_emirate: matching(/^[A-Za-z ]{2,40}$/),
  test_payment: flag, product_otc: flag, sign_in_method: matching(/^(email|google)$/), search_term: value => searchTerm(value),
};

export type Capture = { event: string; properties: Record<string, unknown>; $set?: unknown; $set_once?: unknown };

/** Fault and replay payloads are structured, so they cannot go through the one-value rules. They come from the SDK, never from page
 *  code, and are bounded in size; the recorder masks every input and blocks account, checkout and saved pages before anything is built. */
const structuredKeys = new Set(['$exception_list', '$exception_fingerprint', '$exception_level', '$exception_handled', '$exception_personURL',
  '$exception_types', '$exception_values', '$exception_sources', '$exception_functions', '$exception_synthetic', '$exception_issue_id',
  '$snapshot_data', '$snapshot_source', '$snapshot_bytes', '$session_recording_start_reason', '$session_recording_canvas_recording',
  '$sdk_debug_replay_internal_buffer_length', '$sdk_debug_replay_internal_buffer_size', '$lib_rate_limit_remaining_tokens', '$recording_status']);
const bounded = (value: unknown) => { try { return JSON.stringify(value).length <= 2_500_000 ? value : undefined; } catch { return undefined; } };

function safeProperty(key: string, value: unknown, origin: string): unknown {
  if (structuredKeys.has(key)) return bounded(value);
  if (sdkKeys.has(key)) return value === null || ['string', 'number', 'boolean'].includes(typeof value) ? value : undefined;
  if (Object.hasOwn(shopKeys, key)) return shopKeys[key]!(value);
  const name = key.replace(/^\$session_entry_/, '$');
  if (name === '$current_url' || name === '$url') return safeUrl(value);
  if (name === '$pathname' || key === '$prev_pageview_pathname') return typeof value === 'string' ? safePath(value) ?? undefined : undefined;
  if (name === '$referrer') return safeReferrer(value, origin);
  if (name === '$referring_domain') return domain(value);
  if ((campaignKeys as readonly string[]).includes(key.replace(/^\$session_entry_/, ''))) return campaignTag(value);
  return undefined;
}

/** The provider's last hook before a request. Returns `null` to drop the whole event. */
export function sanitizeCapture<T extends Capture>(capture: T | null, origin: string): T | null {
  if (!capture || !events.has(capture.event)) return null;
  const { $current_url: url, $pathname: path } = capture.properties;
  const parsed = parseUrl(url);
  if ((parsed && safePath(parsed.pathname) === null) || (typeof path === 'string' && safePath(path) === null)) return null;
  const properties: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(capture.properties)) {
    const safe = safeProperty(key, value, origin);
    if (safe !== undefined) properties[key] = safe;
  }
  const result: Capture = { ...capture, properties };
  // Person properties are never written: shoppers are not identified.
  delete result.$set;
  delete result.$set_once;
  return result as T;
}

export type ProductSignal = { product_id: string; catalog_id?: string; product_name: string; product_category: string; product_brand?: string; price_aed: number; product_otc?: boolean };

/** The shopper's search words, or nothing when they could hold a phone, email or ID number. Medicine names are kept (owner decision, 6 Dec 2026). */
export function searchTerm(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const term = value.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!term || term.length > 80 || term.includes('@') || (term.match(/\p{Nd}/gu)?.length ?? 0) >= 7) return undefined;
  return term;
}

/** Every product is named (owner decision, 6 Dec 2026), prescription medicines included. `product_otc` marks the ones that are not plain
 *  general-sale goods: they are named only with permission, never in anonymous counts. */
export function productSignal(product: { _id: string; product_id?: string | undefined; name: string; productType?: string | undefined; brand?: string | undefined; familyBrand?: string | undefined; category: { name: string } }, price: number): ProductSignal | undefined {
  const brand = (product.brand || product.familyBrand)?.slice(0, 100);
  return { product_id: product._id, ...(product.product_id ? { catalog_id: product.product_id } : {}), product_name: product.name.slice(0, 200), product_category: product.category.name.slice(0, 100),
    ...(brand ? { product_brand: brand } : {}), price_aed: price, ...(product.productType !== 'general' ? { product_otc: true } : {}) };
}

/** A product address names the product, and a medicine may be named only with permission. A page view does not say what
 *  kind of product its page shows, so without permission every product address becomes the page type. */
export const withoutProductAddress = (value: string) => value.replace(/(\/products\/)[^/?#]+/, '$1:product');
const addressKey = /url|pathname|referrer/i;

/** The privacy page promises these only with permission: screen replay, and repeated or unanswered clicks. */
const permissionOnly = new Set(['$snapshot', '$rageclick', '$dead_click']);

/** What a fault report may keep without permission. The browser string is what the provider's cookieless code is worked out from. */
const faultKeys = new Set(['token', 'distinct_id', '$insert_id', '$time', '$lib', '$lib_version', '$host', '$cookieless_mode', '$process_person_profile', '$config_defaults', '$raw_user_agent',
  '$browser', '$browser_version', '$os', '$os_version', '$device_type', '$timezone', '$timezone_offset', '$exception_level']);

/** A page fault is reported whatever the shopper chose (owner decision, 27 Dec 2026): the shop cannot be kept working otherwise. Without
 *  permission only the kind of fault and the place in our own script files is kept. The message can quote the page, and an
 *  address can name a medicine, so both are left out. */
function faultOnly(value: unknown) {
  const list = Array.isArray(value) ? value as Record<string, unknown>[] : [];
  return list.slice(0, 3).map(item => {
    const frames = ((item?.stacktrace as { frames?: unknown } | undefined)?.frames), type = typeof item?.type === 'string' && /^[A-Za-z]{1,60}$/.test(item.type) ? item.type : 'Error';
    const kept = (Array.isArray(frames) ? frames as Record<string, unknown>[] : []).slice(-30).map(frame => {
      const file = typeof frame.filename === 'string' ? /\/_next\/static\/[A-Za-z0-9_.~/-]{1,200}\.js/.exec(frame.filename)?.[0] : undefined;
      return { platform: 'web:javascript', filename: file ? `https://alminapharmacy.com${file}` : 'page', function: typeof frame.function === 'string' && /^[\w$.<>? ]{1,100}$/.test(frame.function) ? frame.function : '?',
        ...(typeof frame.lineno === 'number' ? { lineno: frame.lineno } : {}), ...(typeof frame.colno === 'number' ? { colno: frame.colno } : {}), in_app: Boolean(file) };
    });
    return { type, value: 'Page fault', mechanism: { handled: (item?.mechanism as { handled?: unknown } | undefined)?.handled === true, synthetic: false }, ...(kept.length ? { stacktrace: { type: 'raw', frames: kept } } : {}) };
  });
}

/** Without permission, anonymous counts carry no search words, no medicine details and no product addresses. */
export function withoutPermission<T extends Capture>(capture: T | null): T | null {
  if (!capture || permissionOnly.has(capture.event)) return null;
  const properties = { ...capture.properties };
  delete properties.search_term;
  if (capture.event === '$exception') {
    // The page is left out as well: the fault's place in our script files is what is needed to repair it.
    for (const key of Object.keys(properties)) if (!faultKeys.has(key)) delete properties[key];
    properties.$exception_list = faultOnly(capture.properties.$exception_list);
  }
  for (const [key, value] of Object.entries(properties)) if (addressKey.test(key) && typeof value === 'string') properties[key] = withoutProductAddress(value);
  if (properties.product_otc) for (const key of ['product_otc', 'product_id', 'catalog_id', 'product_name', 'product_category', 'product_brand', 'price_aed']) delete properties[key];
  return { ...capture, properties };
}

export function contactChannel(href: string): 'phone' | 'whatsapp' | 'email' | undefined {
  if (href.startsWith('tel:')) return 'phone';
  if (href.startsWith('mailto:')) return 'email';
  return /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href) ? 'whatsapp' : undefined;
}

/** What a contact link says about where it sat, from the attributes the shop puts on it. Anything else is left out. */
export function contactContext(read: (name: string) => string | null): Record<string, unknown> {
  const source = read('data-contact-source');
  if (!source) return {};
  const term = read('data-missing-term');
  return { contact_source: source, ...(term && term.length <= 60 ? { missing_term: term } : {}),
    ...(read('data-missing-section') ? { missing_section: read('data-missing-section') } : {}), ...(read('data-assisted') === 'true' ? { assisted: true } : {}) };
}
