/** Meta (Facebook and Instagram) Pixel as a third destination of the same filtered events. It exists so shop ads can find buyers
 *  and so catalogue ads can show people the products they looked at.
 *
 *  Rules, stricter than for Google because a pharmacy's pages can name a medicine or a health condition:
 *  - it loads only with the shopper's permission and no privacy signal, and is switched off again if permission is withdrawn;
 *  - no automatic configuration, no automatic page events, no advanced matching: only the events listed below are sent;
 *  - products are sent by catalogue ID only (the `id` of the Meta feed), never for a medicine, only from ordinary retail categories
 *    (skincare, hair, baby, sports nutrition and the like), and not when the name speaks of a condition or a dose form. The page address does carry the
 *    product's name, so a product that may not be reported keeps its page from Meta too;
 *  - the pixel reads the page address itself, at the moment it sends. So every event waits until the shopper is on a page whose address
 *    may be seen (`metaAddressAllowed`): one that cannot name a medicine, a health matter, a brand or search words. */
type Properties = Record<string, unknown>;
export type MetaEvent = { name: string; params: Properties; eventId?: string };

const slug = (value: string) => value.toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Both lists are read together and anything unknown is withheld, so a new or renamed health category is private by default. */
const retail = /(?:^|-)(?:skin|face|hair|shampoo|conditioner|beauty|cosmetic|make-?up|nail|lips?(?:-|$)|fragrance|perfume|cologne|deodorant|body|sun(?:-|$)|soap|lotion|moisturi|serum|cream|razor|epilator|baby|diaper|feeding|oral-care|dental-care|toothbrush|electric-toothbrush|mouthwash|hand-care|hand-and-foot-care|foot-care|protein|creatine|bcaa|amino|nutrition|workout|pre-workout|personal-care|mens-care|daily-care)/;
const health = /medic|(?<!serums-)treatment|rash|loss|thinning|acne|dandruff|repair|scar|lice|colic|pain|joint|muscle|pregnan|natal|intimate|feminine|condom|sexual|lubricant|planning|burner|weight|infection|allerg|support|relief|monitor|diabet|sugar|test|vitamin|supplement|mineral/;
export const ordinaryCategory = (name: unknown) => { const value = typeof name === 'string' ? slug(name) : ''; return retail.test(value) && !health.test(value); };

/** Retail shelves also hold treatments: minoxidil and lice shampoo are filed under Hair Care. Word starts,
 *  in a name or an address. Checked against the whole catalogue on 23 Dec 2026; it is a second guard behind the product type, not the first. */
const condition = /(?:^|-)(?:tablets?|tabs?(?:-|$)|capsules?|caplets?|softgels?|folic|regaine|hairgaine|hedrin|clobex|nizoral|aminexil|hair-growth|(?:nan|aptamil|gold)-(?:ar|ha)(?:-|$)|(?:ar|ha)-gold|acne|blemish|pimple|eczema|atop|stelatop|psoria|rosacea|dermatitis|(?:anti)?dandruff|sebor|(?:anti)?hair-?(?:loss|fall|re?grow)|loss|thinning|regrow|minoxidil|ketoconazole|kenazole|(?:derma)?tar(?:-|$)|therapeut|topical|(?:head)?lice|nits|scars?(?:-|$)|ulcer|cold-sore|herpes|fung|antifung|warts?(?:-|$)|corns?(?:-|$)|callus|rash|itch|melasma|hyperpigment|menopaus|matern|prenatal|pregnan|stretch|intimate|feminine|colic|anticolic|lactose|hypoallergenic|h-a(?:-|$)|reflux|diarr|constipat|slim|ayurslim|weight|fat-burn|immun|bone|joint|diabet|cholest|blood|heart|liver|sleep|melatonin|pain|treatment-(?:cream|gel|lotion|shampoo|serum))/;

/** Pages that say nothing about health whoever visits them. */
const plainPages = new Set(['/', '/offers', '/products', '/categories', '/brands', '/cart', '/checkout', '/checkout/stripe', '/about', '/contact', '/shipping', '/returns', '/terms', '/privacy']);
/** Marketing tags (`fbclid`, `brid` and `waaem` are Meta's own click IDs) and page state. `utm_term` is absent on purpose: paid search fills it with the shopper's search words. */
const plainQuery = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_id', 'fbclid', 'brid', 'waaem', 'gclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid', 'srsltid', 'page', 'sort', 'result', 'guest']);

/** Whether Meta may see this address. A product page only when it is the page of `product`, the address of a product already found reportable. */
export function metaAddressAllowed(pathname: string, search = '', product?: string): boolean {
  for (const key of new URLSearchParams(search).keys()) if (!plainQuery.has(key)) return false;
  const path = pathname.replace(/(.)\/$/, '$1');
  if (plainPages.has(path)) return true;
  if (/^\/(ar\/)?products\/[^/]+$/.test(path)) return path === product;
  const listing = /^\/(?:categories|collections)\/([^/]+?)(?:--[a-f0-9]{24})?$/.exec(path);
  return listing ? ordinaryCategory(listing[1]) : false;
}

function content(properties: Properties) {
  if (typeof properties.catalog_id !== 'string' || properties.product_otc || !ordinaryCategory(properties.product_category)
    || typeof properties.product_name !== 'string' || condition.test(slug(properties.product_name))) return undefined;
  const price = Number(properties.price_aed), quantity = Number(properties.quantity ?? 1) || 1;
  return { id: properties.catalog_id, quantity, item_price: price };
}

function shopping(name: string, properties: Properties): MetaEvent | null {
  const item = content(properties);
  if (!item) return null;
  return { name, params: { content_type: 'product', content_ids: [item.id], contents: [item], currency: 'AED', value: Number((item.item_price * item.quantity).toFixed(2)) } };
}

/** What the shop's event becomes, wherever it happened; `sendMeta` decides when it may leave. `properties` must already have passed
 *  `sanitizeCapture`. An empty list means Meta does not receive this event. */
export function metaEvents(event: string, properties: Properties, pathname: string, search = ''): MetaEvent[] {
  const one = (value: MetaEvent | null) => value ? [value] : [];
  switch (event) {
    // A page whose address is private is not counted later from somewhere else. Product pages are counted with their product, below.
    case '$pageview': return metaAddressAllowed(pathname, search) ? [{ name: 'PageView', params: {} }] : [];
    // The page's own product says whether its page may be counted: a page view alone does not know what it shows.
    case 'product_viewed': { const view = condition.test(slug(pathname.split('/').pop() ?? '')) ? null : shopping('ViewContent', properties); return view ? [{ name: 'PageView', params: {} }, view] : []; }
    case 'product_added_to_cart': return one(shopping('AddToCart', properties));
    case 'checkout_started': return [{ name: 'InitiateCheckout', params: { currency: 'AED' } }];
    // The random per-order ID is the event ID, so a repeated or server-sent copy of the sale is counted once.
    case 'checkout_confirmed': return properties.test_payment || typeof properties.value_aed !== 'number' ? []
      : [{ name: 'Purchase', params: { currency: 'AED', value: properties.value_aed }, ...(typeof properties.purchase_id === 'string' ? { eventId: properties.purchase_id } : {}) }];
    default: return [];
  }
}

type Fbq = ((...command: unknown[]) => void) & { callMethod?: (...command: unknown[]) => void; queue: unknown[]; loaded?: boolean; version?: string; push?: unknown; disablePushState?: boolean; disableFirstPartyCookies?: boolean };
type Tagged = Window & { fbq?: Fbq; _fbq?: Fbq };
let loaded: string | undefined;
let stopped = false;
/** Meta's script and this pixel's settings have loaded. Until then the script queues events and reads the address only when it sends them,
 *  which may be another page's by then. */
let ready = false;
/** The product page now open, once its own product was found reportable. */
let productPage: string | undefined;
/** Events waiting for the script, or for a page whose address may be seen. Memory only; gone with the tab or the permission. */
let held: MetaEvent[] = [];

function load(id: string) {
  if (loaded) return;
  loaded = id;
  const win = window as unknown as Tagged;
  const queue: unknown[] = [];
  const fbq = ((...command: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...command); else queue.push(command); }) as Fbq;
  fbq.queue = queue; fbq.loaded = true; fbq.version = '2.0'; fbq.push = fbq;
  win.fbq = fbq; win._fbq = fbq;
  // Single-page navigation is reported by the shop itself, once per page, so Meta's own history hook stays off.
  fbq.disablePushState = true;
  fbq('consent', 'grant');
  fbq('set', 'autoConfig', false, id);
  fbq('init', id);
  const inject = () => {
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    script.onload = () => {
      const go = () => { ready = true; flush(); };
      const settings = document.querySelector('script[src*="/signals/config/"]');
      if (settings) settings.addEventListener('load', go, { once: true }); else go();
    };
    document.head.append(script);
  };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(inject, { timeout: 3000 }); else setTimeout(inject, 1500);
}

function flush() {
  const fbq = (window as unknown as Tagged).fbq, id = loaded;
  if (!id || !fbq || !ready || stopped || !held.length || !metaAddressAllowed(window.location.pathname, window.location.search, productPage)) return;
  const events = held; held = [];
  fbq('consent', 'grant');
  for (const { name, params, eventId } of events) fbq('trackSingle', id, name, params, eventId ? { eventID: eventId } : undefined);
}

/** Only with permission: the caller checks it. `properties` must be sanitized. `pathname` and `search` are where the event happened. */
export function sendMeta(id: string, event: string, properties: Properties, pathname: string, search = '') {
  const events = metaEvents(event, properties, pathname, search);
  if (event === 'product_viewed') productPage = events.length ? pathname : undefined;
  stopped = false;
  if (events.length) { held = [...held, ...events].slice(-20); load(id); }
  flush();
}

/** Permission withdrawn or a privacy signal: stop sending and remove what Meta stored. */
export function stopMeta() {
  const fbq = (window as unknown as Tagged).fbq;
  if (loaded && fbq && !stopped) fbq('consent', 'revoke');
  stopped = true; held = []; productPage = undefined;
  const labels = window.location.hostname.split('.');
  const domains = ['', ...labels.map((_, index) => `; domain=.${labels.slice(index).join('.')}`)];
  for (const name of document.cookie.split(';').map(part => part.trim().split('=')[0]!)) {
    if (name === '_fbp' || name === '_fbc') for (const domain of domains) document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
  }
}
