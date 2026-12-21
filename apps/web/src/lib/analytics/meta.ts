/** Meta (Facebook and Instagram) Pixel as a third destination of the same filtered events. It exists so shop ads can find buyers
 *  and so catalogue ads can show people the products they looked at.
 *
 *  Rules, stricter than for Google because a pharmacy's pages can name a medicine:
 *  - it loads only with the shopper's permission and no privacy signal, and is switched off again if permission is withdrawn;
 *  - no automatic configuration, no automatic page events, no advanced matching: only the events listed below are sent;
 *  - products are sent by catalogue ID only (the `id` of the Meta feed), never by name, and never for a medicine;
 *  - the pixel reads the page address itself, so nothing is sent from a page whose address could name a medicine or hold search words. */
type Properties = Record<string, unknown>;
export type MetaEvent = { name: string; params: Properties; eventId?: string };

/** Addresses that may name a medicine or hold a person's search words or details. Product pages count only through `ViewContent`,
 *  which is sent for general-sale products alone. */
const withheldPage = /^\/(ar\/)?(products\/|search(\/|$)|account(\/|$)|unsubscribe(\/|$)|admin(\/|$)|wholesale(\/|$))/;
export const metaPageAllowed = (pathname: string) => !withheldPage.test(pathname);
/** Product pages are open to the shopping events, which already exclude medicines. */
const shoppingPageAllowed = (pathname: string) => !/^\/(ar\/)?(search(\/|$)|account(\/|$)|unsubscribe(\/|$)|admin(\/|$)|wholesale(\/|$))/.test(pathname);

const catalogueId = (properties: Properties) => typeof properties.catalog_id === 'string' && !properties.product_otc ? properties.catalog_id : undefined;

function content(properties: Properties) {
  const id = catalogueId(properties);
  if (!id) return undefined;
  const price = Number(properties.price_aed), quantity = Number(properties.quantity ?? 1) || 1;
  return { id, quantity, item_price: price };
}

function shopping(name: string, properties: Properties, pathname: string): MetaEvent | null {
  if (!shoppingPageAllowed(pathname)) return null;
  const item = content(properties);
  if (!item) return null;
  return { name, params: { content_type: 'product', content_ids: [item.id], contents: [item], currency: 'AED', value: Number((item.item_price * item.quantity).toFixed(2)) } };
}

/** `properties` must already have passed `sanitizeCapture`. `null` means Meta does not receive this event. */
export function metaEvent(event: string, properties: Properties, pathname = String(properties.$pathname ?? '')): MetaEvent | null {
  switch (event) {
    case '$pageview': return metaPageAllowed(pathname) ? { name: 'PageView', params: {} } : null;
    // Product pages: only general-sale products are reported, by catalogue ID. Anything else on the page is dropped.
    case 'product_viewed': return shopping('ViewContent', properties, pathname);
    case 'product_added_to_cart': return shopping('AddToCart', properties, pathname);
    case 'checkout_started': return metaPageAllowed(pathname) ? { name: 'InitiateCheckout', params: { currency: 'AED' } } : null;
    // The random per-order ID is the event ID, so a repeated or server-sent copy of the sale is counted once.
    case 'checkout_confirmed': return properties.test_payment || typeof properties.value_aed !== 'number' ? null
      : { name: 'Purchase', params: { currency: 'AED', value: properties.value_aed }, ...(typeof properties.purchase_id === 'string' ? { eventId: properties.purchase_id } : {}) };
    default: return null;
  }
}

type Fbq = ((...command: unknown[]) => void) & { callMethod?: (...command: unknown[]) => void; queue: unknown[]; loaded?: boolean; version?: string; push?: unknown; disablePushState?: boolean; disableFirstPartyCookies?: boolean };
type Tagged = Window & { fbq?: Fbq; _fbq?: Fbq };
let loaded: string | undefined;
let stopped = false;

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
    document.head.append(script);
  };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(inject, { timeout: 3000 }); else setTimeout(inject, 1500);
}

/** Only with permission: the caller checks it. `properties` must be sanitized. */
export function sendMeta(id: string, event: string, properties: Properties, pathname: string) {
  const mapped = metaEvent(event, properties, pathname);
  if (!mapped) return;
  stopped = false;
  load(id);
  const fbq = (window as unknown as Tagged).fbq;
  if (!fbq) return;
  fbq('consent', 'grant');
  fbq('trackSingle', id, mapped.name, mapped.params, mapped.eventId ? { eventID: mapped.eventId } : undefined);
}

/** Permission withdrawn or a privacy signal: stop sending and remove what Meta stored. */
export function stopMeta() {
  const fbq = (window as unknown as Tagged).fbq;
  if (loaded && fbq && !stopped) fbq('consent', 'revoke');
  stopped = true;
  const labels = window.location.hostname.split('.');
  const domains = ['', ...labels.map((_, index) => `; domain=.${labels.slice(index).join('.')}`)];
  for (const name of document.cookie.split(';').map(part => part.trim().split('=')[0]!)) {
    if (name === '_fbp' || name === '_fbc') for (const domain of domains) document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
  }
}
