import { track } from './client';
import { visitSource } from '../attribution/order-source';

type Totals = { totalMinor: number; lines: readonly { quantity: number }[] };

/** Device-only memory of the purchase IDs already sent, so a repeat of the same order (another tab, the card return page
 *  read again) carries the same ID and Google counts the sale once. The newest 20 are kept. */
const purchaseIdsKey = 'almina.analytics.purchase-ids';
const kept = 20;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A random ID for one order, the same each time that order is reported from this device. It is not derived from the order
 *  number: order numbers are sequential, so even a hash of one could be reversed by trying every number. */
export function purchaseId(orderId: string, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeLocalStorage(), preferred?: string): string {
  let known: [string, string][] = [];
  try {
    const stored: unknown = JSON.parse(storage?.getItem(purchaseIdsKey) ?? '[]');
    if (Array.isArray(stored)) known = stored.filter((entry): entry is [string, string] => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string');
  } catch { /* Unreadable memory: start again. */ }
  const found = known.find(([order]) => order === orderId)?.[1];
  if (found) return found;
  // The ID the checkout already handed the API for the server-side copy, so the browser and server events count as one sale.
  const id = preferred && uuid.test(preferred) ? preferred : crypto.randomUUID();
  try { storage?.setItem(purchaseIdsKey, JSON.stringify([...known, [orderId, id]].slice(-kept))); } catch { /* Report without the memory. */ }
  return id;
}
function safeLocalStorage() { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } }

/** Order value and size, a random purchase ID, and the link or site that brought the visit: no order number, products or customer details. */
export function purchaseDetails(totals: Totals, payment: string, orderId?: string, eventId?: string) {
  const from = visitSource();
  return { ...(from?.source ? { order_source: from.source } : {}), ...(from?.medium ? { order_medium: from.medium } : {}), ...(from?.campaign ? { order_campaign: from.campaign } : {}), ...(from?.referrerDomain ? { order_referrer: from.referrerDomain } : {}),
    value_aed: totals.totalMinor / 100, item_count: totals.lines.reduce((sum, line) => sum + line.quantity, 0), payment_method: payment,
    ...(orderId ? { purchase_id: purchaseId(orderId, undefined, eventId) } : {}) };
}

/** The card return page re-reads payment status, so each paid order is counted once per tab. The order number stays on the device. */
export function trackCardPurchase(orderId: string, totals: Totals, eventId?: string) {
  const key = `almina.analytics.counted.${orderId}`;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* Count without the guard. */ }
  track('checkout_confirmed', purchaseDetails(totals, 'stripe', orderId, eventId));
}
