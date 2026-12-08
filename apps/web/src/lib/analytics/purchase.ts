import { track } from './client';

type Totals = { totalMinor: number; lines: readonly { quantity: number }[] };

/** Device-only memory of the purchase IDs already sent, so a repeat of the same order (another tab, the card return page
 *  read again) carries the same ID and Google counts the sale once. The newest 20 are kept. */
const purchaseIdsKey = 'almina.analytics.purchase-ids';
const kept = 20;

/** A random ID for one order, the same each time that order is reported from this device. It is not derived from the order
 *  number: order numbers are sequential, so even a hash of one could be reversed by trying every number. */
export function purchaseId(orderId: string, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeLocalStorage()): string {
  let known: [string, string][] = [];
  try {
    const stored: unknown = JSON.parse(storage?.getItem(purchaseIdsKey) ?? '[]');
    if (Array.isArray(stored)) known = stored.filter((entry): entry is [string, string] => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string');
  } catch { /* Unreadable memory: start again. */ }
  const found = known.find(([order]) => order === orderId)?.[1];
  if (found) return found;
  const id = crypto.randomUUID();
  try { storage?.setItem(purchaseIdsKey, JSON.stringify([...known, [orderId, id]].slice(-kept))); } catch { /* Report without the memory. */ }
  return id;
}
function safeLocalStorage() { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } }

/** Order value and size, and a random purchase ID: no order number, products or customer details. */
export function purchaseDetails(totals: Totals, payment: string, orderId?: string) {
  return { value_aed: totals.totalMinor / 100, item_count: totals.lines.reduce((sum, line) => sum + line.quantity, 0), payment_method: payment,
    ...(orderId ? { purchase_id: purchaseId(orderId) } : {}) };
}

/** The card return page re-reads payment status, so each paid order is counted once per tab. The order number stays on the device. */
export function trackCardPurchase(orderId: string, totals: Totals) {
  const key = `almina.analytics.counted.${orderId}`;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* Count without the guard. */ }
  track('checkout_confirmed', purchaseDetails(totals, 'stripe', orderId));
}
