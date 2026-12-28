import { checkoutInputSchema, type CheckoutInput } from '@almina/contracts';

/** The exact order intent that was submitted, kept in this tab so a retry cannot order twice. */
export const pendingKey = 'almina.checkout.pending.v1';
const draftKey = 'almina.checkout.draft.v1';
const paidKey = 'almina.checkout.paid.v1';
const draftSchema = checkoutInputSchema.shape.customer;

/** Throws when stored data is unreadable, so a possibly submitted order is never silently forgotten. */
export function readPending(): CheckoutInput | null {
  const raw = sessionStorage.getItem(pendingKey);
  return raw ? checkoutInputSchema.parse(JSON.parse(raw)) : null;
}
export function savePending(input: CheckoutInput) { sessionStorage.setItem(pendingKey, JSON.stringify(input)); }
export function clearPending() {
  try { sessionStorage.removeItem(pendingKey); } catch { /* The same key still cannot duplicate an order. */ }
}

/** The server confirmed this payment. Its receipt can still be reloaded, but checkout is free for the next order. */
export function markPaid(input: CheckoutInput) {
  clearDraft();
  try { sessionStorage.setItem(paidKey, input.idempotencyKey); } catch { /* The receipt screen still offers a way on. */ }
}
export function wasPaid(input: CheckoutInput) {
  try { return sessionStorage.getItem(paidKey) === input.idempotencyKey; } catch { return false; }
}

/** After a card payment that did not go through, a visit to sign in for a coupon, or a look back at the basket, checkout
 *  starts again with the details already typed. Kept in this tab only. `place` is the delivery spot saved on the device at
 *  the time, so a spot chosen since then wins over the one in the draft. */
export function saveDraft(customer: CheckoutInput['customer'], payment: CheckoutInput['customer']['payment'], place?: string) {
  try { sessionStorage.setItem(draftKey, JSON.stringify({ customer: { ...customer, payment }, ...(place === undefined ? {} : { place }) })); } catch { /* The customer types the details again. */ }
}
/** Read once: later visits start from the saved delivery place as usual. */
export function takeDraft(): { customer: CheckoutInput['customer']; place?: string } | null {
  try {
    const raw = sessionStorage.getItem(draftKey);
    if (!raw) return null;
    sessionStorage.removeItem(draftKey);
    const stored = JSON.parse(raw) as { customer?: unknown; place?: unknown };
    // A tab opened before this shape existed holds the customer alone.
    const draft = draftSchema.safeParse(stored.customer ?? stored);
    return draft.success ? { customer: draft.data, ...(typeof stored.place === 'string' ? { place: stored.place } : {}) } : null;
  } catch { return null; }
}
/** The order is placed, so the next one starts clean. */
export function clearDraft() { try { sessionStorage.removeItem(draftKey); } catch { /* It is read once anyway. */ } }
