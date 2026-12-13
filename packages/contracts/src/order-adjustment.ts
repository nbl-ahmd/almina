import { z } from 'zod';
import { quoteDtoSchema, handledBySchema, type Quote } from './commerce';

/** Supplying less than was ordered. The customer's original order snapshot is never changed: the supplied quantities are
 *  stored beside it, and this one function works out their amounts for both the server and the staff preview. */
export const orderAdjustmentInputSchema = z.object({
  /** The adjustment revision the staff member was looking at (0 for an untouched order). */
  revision: z.number().int().min(0).max(1000),
  items: z.array(z.object({ productId: z.string().regex(/^[a-f0-9]{24}$/i), quantity: z.number().int().min(0).max(1000) }).strict()).min(1).max(100),
  reason: z.string().trim().min(3).max(300),
  customerAgreed: z.literal(true),
  /** Who agreed this with the customer. A branch login is shared, so it must be typed there. */
  handledBy: handledBySchema,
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
  const kept = ordered.lines.flatMap(line => {
    const quantity = quantities.get(line.productId) ?? line.quantity;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > line.quantity) throw new RangeError('Invalid supplied quantity');
    if (quantity === 0) return [];
    const base = line.salePriceMinor ?? line.unitPriceMinor;
    const coupon = line.couponDiscountMinor === undefined ? undefined : quantity === line.quantity ? line.couponDiscountMinor : share(line.couponDiscountMinor, quantity, line.quantity);
    return [{ line, quantity, base, coupon, room: Math.max(0, base * quantity - (coupon ?? 0)) }];
  });
  if (!kept.length) throw new RangeError('At least one item must be supplied');
  if (kept.length === ordered.lines.length && kept.every(item => item.quantity === item.line.quantity)) return ordered;
  // A reward voucher is credit the customer has already spent, so all of it stays on what is still supplied.
  const room = kept.reduce((total, item) => total + item.room, 0), credit = Math.min(ordered.voucher?.discountMinor ?? 0, room);
  const vouchers = kept.map(item => room ? Number(BigInt(credit) * BigInt(item.room) / BigInt(room)) : 0);
  for (let index = 0, left = credit - vouchers.reduce((total, value) => total + value, 0); left > 0; index = (index + 1) % kept.length) {
    if (vouchers[index]! < kept[index]!.room) { vouchers[index]! += 1; left -= 1; }
  }
  const lines = kept.map(({ line, quantity, coupon, room: before }, index) => {
    const voucher = ordered.voucher ? vouchers[index]! : undefined;
    const charged = before - (voucher ?? 0);
    // The checkout rule: VAT rounded once per line, half up; inclusive VAT is inside the charge.
    const denominator = ordered.vatMode === 'inclusive' ? 10000 + line.taxRateBps : 10000;
    const taxMinor = Number((BigInt(charged) * BigInt(line.taxRateBps) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));
    return { ...line, quantity, ...(voucher === undefined ? {} : { voucherDiscountMinor: voucher }), ...(coupon === undefined ? {} : { couponDiscountMinor: coupon }),
      taxMinor, discountMinor: line.unitPriceMinor * quantity - charged, lineTotalMinor: charged + (ordered.vatMode === 'exclusive' ? taxMinor : 0) };
  });
  const sum = (pick: (line: Quote['lines'][number]) => number) => lines.reduce((total, line) => total + pick(line), 0);
  const { coupon, voucher, ...rest } = ordered;
  const couponDiscount = sum(line => line.couponDiscountMinor ?? 0);
  return { ...rest, lines,
    ...(coupon && couponDiscount > 0 ? { coupon: { code: coupon.code, discountMinor: couponDiscount } } : {}),
    ...(voucher ? { voucher: { code: voucher.code, discountMinor: sum(line => line.voucherDiscountMinor ?? 0) } } : {}),
    subtotalMinor: sum(line => (line.salePriceMinor ?? line.unitPriceMinor) * line.quantity), discountMinor: sum(line => line.discountMinor),
    taxMinor: sum(line => line.taxMinor), totalMinor: sum(line => line.lineTotalMinor) + ordered.deliveryFeeMinor };
}
