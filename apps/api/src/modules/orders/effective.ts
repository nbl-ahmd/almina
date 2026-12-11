import { ObjectId, type Document } from 'mongodb';

/** The order as it will be (or was) supplied. `lines` and `totals` as stored are the customer's original order and are never
 *  rewritten; once staff supply less, everything about money, stock held and goods delivered must be read through this. */
export function effectiveOrder<T extends Document>(order: T): T {
  const totals = order?.adjustment?.totals as Document | undefined;
  if (!totals || !Array.isArray(totals.lines)) return order;
  return { ...order, lines: totals.lines, totals,
    cartItems: (totals.lines as Document[]).map(line => ({ _id: new ObjectId(String(line.productId)), quantity: line.quantity })),
    ...(order.customer ? { customer: { ...order.customer, totalprice: String((totals.subtotalMinor + totals.discountMinor - (totals.voucher?.discountMinor ?? 0) - (totals.coupon?.discountMinor ?? 0)) / 100),
      totalSalePrice: totals.subtotalMinor / 100, totalVat: totals.taxMinor / 100, totalAmount: totals.totalMinor / 100 } } : {}) };
}
/** The same rule for aggregation pipelines. */
export const effectiveStage: Document = { $set: { totals: { $ifNull: ['$adjustment.totals', '$totals'] }, lines: { $ifNull: ['$adjustment.totals.lines', '$lines'] } } };
