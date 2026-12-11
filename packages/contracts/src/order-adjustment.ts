import { z } from 'zod';
import { quoteDtoSchema, type Quote } from './commerce';

/** Supplying less than was ordered. The customer's original order snapshot is never changed: the supplied quantities are
 *  stored beside it, and this one function works out their amounts for both the server and the staff preview. */
export const orderAdjustmentInputSchema = z.object({
  /** The adjustment revision the staff member was looking at (0 for an untouched order). */
  revision: z.number().int().min(0).max(1000),
  items: z.array(z.object({ productId: z.string().regex(/^[a-f0-9]{24}$/i), quantity: z.number().int().min(0).max(1000) }).strict()).min(1).max(100),
  reason: z.string().trim().min(3).max(300),
  customerAgreed: z.literal(true),
}).strict();
export type OrderAdjustmentInput = z.infer<typeof orderAdjustmentInputSchema>;

/** What staff screens receive for an order that can be, or has been, supplied in part. */
export const orderFulfilmentSchema = z.object({
  revision: z.number().int().nonnegative(), adjustable: z.boolean(),
  ordered: quoteDtoSchema, supplied: quoteDtoSchema,
  reason: z.string().max(300).optional(), adjustedAt: z.iso.datetime().optional(),
  /** Card orders only. `on_dispatch` has not been asked of Stripe yet. */
  refund: z.object({ amountMinor: z.number().int().nonnegative(), state: z.enum(['on_dispatch', 'requested', 'sent', 'attention']) }).strict().optional(),
}).strict();
export type OrderFulfilment = z.infer<typeof orderFulfilmentSchema>;

/** `part` of `whole` units of an amount, rounded up so a discount never shrinks against the customer. */
const share = (amount: number, part: number, whole: number) => Number((BigInt(amount) * BigInt(part) + BigInt(whole - 1)) / BigInt(whole));

/** Amounts for the quantities that will be supplied, always worked out from the original order so rounding cannot drift.
 *  Unit prices, VAT rates and the delivery fee are the ones the customer accepted: a shortage never makes them pay more. */
export function adjustQuote(ordered: Quote, quantities: ReadonlyMap<string, number>): Quote {
  const lines = ordered.lines.flatMap(line => {
    const quantity = quantities.get(line.productId) ?? line.quantity;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > line.quantity) throw new RangeError('Invalid supplied quantity');
    if (quantity === 0) return [];
    if (quantity === line.quantity) return [line];
    const base = line.salePriceMinor ?? line.unitPriceMinor;
    const voucher = line.voucherDiscountMinor === undefined ? undefined : share(line.voucherDiscountMinor, quantity, line.quantity);
    const coupon = line.couponDiscountMinor === undefined ? undefined : share(line.couponDiscountMinor, quantity, line.quantity);
    const charged = Math.max(0, base * quantity - (voucher ?? 0) - (coupon ?? 0));
    // The checkout rule: VAT rounded once per line, half up; inclusive VAT is inside the charge.
    const denominator = ordered.vatMode === 'inclusive' ? 10000 + line.taxRateBps : 10000;
    const taxMinor = Number((BigInt(charged) * BigInt(line.taxRateBps) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));
    return [{ ...line, quantity, ...(voucher === undefined ? {} : { voucherDiscountMinor: voucher }), ...(coupon === undefined ? {} : { couponDiscountMinor: coupon }),
      taxMinor, discountMinor: line.unitPriceMinor * quantity - charged, lineTotalMinor: charged + (ordered.vatMode === 'exclusive' ? taxMinor : 0) }];
  });
  if (!lines.length) throw new RangeError('At least one item must be supplied');
  const sum = (pick: (line: Quote['lines'][number]) => number) => lines.reduce((total, line) => total + pick(line), 0);
  const { coupon, voucher, ...rest } = ordered;
  const couponDiscount = sum(line => line.couponDiscountMinor ?? 0);
  return { ...rest, lines,
    ...(coupon && couponDiscount > 0 ? { coupon: { code: coupon.code, discountMinor: couponDiscount } } : {}),
    ...(voucher ? { voucher: { code: voucher.code, discountMinor: sum(line => line.voucherDiscountMinor ?? 0) } } : {}),
    subtotalMinor: sum(line => (line.salePriceMinor ?? line.unitPriceMinor) * line.quantity), discountMinor: sum(line => line.discountMinor),
    taxMinor: sum(line => line.taxMinor), totalMinor: sum(line => line.lineTotalMinor) + ordered.deliveryFeeMinor };
}
