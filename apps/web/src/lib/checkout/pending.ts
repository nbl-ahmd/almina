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
  try { sessionStorage.setItem(paidKey, input.idempotencyKey); } catch { /* The receipt screen still offers a way on. */ }
}
export function wasPaid(input: CheckoutInput) {
  try { return sessionStorage.getItem(paidKey) === input.idempotencyKey; } catch { return false; }
}

/** After a card payment that did not go through, or a visit to sign in for a coupon, checkout starts again with the
 *  details already typed. */
export function saveDraft(customer: CheckoutInput['customer'], payment: CheckoutInput['customer']['payment']) {
  try { sessionStorage.setItem(draftKey, JSON.stringify({ ...customer, payment })); } catch { /* The customer types the details again. */ }
}
/** Read once: later visits start from the saved delivery place as usual. */
export function takeDraft(): CheckoutInput['customer'] | null {
  try {
    const raw = sessionStorage.getItem(draftKey);
    if (!raw) return null;
    sessionStorage.removeItem(draftKey);
    const draft = draftSchema.safeParse(JSON.parse(raw));
    return draft.success ? draft.data : null;
  } catch { return null; }
}
