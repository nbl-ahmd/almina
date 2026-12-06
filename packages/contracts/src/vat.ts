/** VAT on one product price, in whole fils. A product stores only a yes/no `vat` flag: the amount is never saved, it follows from
 *  the price and the shop's commerce policy. These are display and entry helpers for staff screens; checkout calculates its own
 *  figures (once per order line) and `tests/product-vat.test.ts` holds the two to the same rounding. */
export type VatPolicy = { vatMode: 'inclusive' | 'exclusive'; vatRateBps: number };
export type VatBreakdown = { netMinor: number; vatMinor: number; grossMinor: number };

const safe = (value: bigint) => value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
const halfUp = (value: bigint, numerator: number, denominator: number) =>
  (value * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator);
const valid = (minor: number, rateBps: number) => Number.isSafeInteger(minor) && minor >= 0 && Number.isInteger(rateBps) && rateBps >= 0;

/** A price as typed or stored ("12", "12.5", 12.5) in fils; null for anything with a fraction of a fils, a sign or no digits. */
export function decimalToMinor(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  return match ? safe(BigInt(match[1]!) * BigInt(100) + BigInt((match[2] ?? '').padEnd(2, '0'))) : null;
}
export function minorToDecimal(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
}
/** Splits a saved price. With inclusive pricing the price already contains the VAT; with exclusive pricing VAT is added to it. */
export function vatBreakdown(priceMinor: number, policy: VatPolicy): VatBreakdown | null {
  if (!valid(priceMinor, policy.vatRateBps)) return null;
  const inclusive = policy.vatMode === 'inclusive';
  const tax = safe(halfUp(BigInt(priceMinor), policy.vatRateBps, inclusive ? 10000 + policy.vatRateBps : 10000));
  if (tax === null) return null;
  if (inclusive) return { netMinor: priceMinor - tax, vatMinor: tax, grossMinor: priceMinor };
  const gross = safe(BigInt(priceMinor) + BigInt(tax));
  return gross === null ? null : { netMinor: priceMinor, vatMinor: tax, grossMinor: gross };
}
/** The VAT-inclusive price for a price before VAT, rounded as the catalogue import rounds it. Splitting the result with
 *  `vatBreakdown` returns the same price before VAT. The reverse is not always possible: a few inclusive prices have no
 *  whole-fils price before VAT that rounds back to them, so a saved price must never be rebuilt from its parts. */
export function grossFromNetMinor(netMinor: number, rateBps: number): number | null {
  if (!valid(netMinor, rateBps)) return null;
  return safe(BigInt(netMinor) + halfUp(BigInt(netMinor), rateBps, 10000));
}
