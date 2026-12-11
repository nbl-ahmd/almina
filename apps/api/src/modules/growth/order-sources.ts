import { effectiveStage } from '../orders/effective.js';
import type { Db, Document } from 'mongodb';
import { marketingAttribution, type OrderSources } from '@almina/contracts';

const fields = ['orders', 'revenueMinor', 'dispatchedOrders', 'dispatchedRevenueMinor', 'cancelledOrders'] as const;
type Totals = Record<typeof fields[number], number>;
const empty = (): Totals => ({ orders: 0, revenueMinor: 0, dispatchedOrders: 0, dispatchedRevenueMinor: 0, cancelledOrders: 0 });
function add(target: Totals, row: Totals) { for (const field of fields) target[field] += row[field]; }
const listed = 50;

/** Retail orders and order value by the marketing source stored on each order. Aggregates only; no order or customer leaves here.
 *  A cancelled or refunded order is counted only as cancelled, and a card payment that has not been received is not an order yet. */
export async function orderSources(db: Db, start: Date, end: Date): Promise<OrderSources> {
  const closed = { $or: [{ $in: ['$status', ['cancelled', 'refunded']] }, { $eq: ['$payment.state', 'refunded'] }] };
  const sold = { $not: [closed] };
  const dispatched = { $and: [sold, { $eq: ['$status', 'dispatched'] }] };
  const value = { $ifNull: ['$totals.totalMinor', 0] };
  const when = (condition: Document, then: unknown) => ({ $sum: { $cond: [condition, then, 0] } });
  const groups = await db.collection('orders').aggregate<Document>([
    { $match: { schemaVersion: 2, createdAt: { $gte: start, $lt: end }, channel: { $ne: 'wholesale' },
      'payment.testMode': { $ne: true }, 'payment.state': { $nin: ['awaiting_payment', 'expired'] } } },
    effectiveStage,
    { $group: { _id: { source: '$marketingAttribution.source', medium: '$marketingAttribution.medium',
      campaign: '$marketingAttribution.campaign', referrerDomain: '$marketingAttribution.referrerDomain' },
    orders: when(sold, 1), revenueMinor: when(sold, value), dispatchedOrders: when(dispatched, 1),
    dispatchedRevenueMinor: when(dispatched, value), cancelledOrders: when(closed, 1) } },
  ], { maxTimeMS: 5000 }).toArray();

  const sources = new Map<string, OrderSources['rows'][number]>();
  const unrecorded = empty();
  for (const group of groups) {
    const totals = Object.fromEntries(fields.map(field => [field, Number(group[field]) || 0])) as Totals;
    // Stored values are validated again on the way out, so an edited or imported document cannot break the report.
    const stored = marketingAttribution(group._id);
    if (!stored) { add(unrecorded, totals); continue; }
    // Without a campaign tag the referring site is the source; a tagged source wins over it.
    const source = stored.source ?? stored.referrerDomain ?? null;
    const row = { source, medium: stored.medium ?? null, campaign: stored.campaign ?? null, referral: !stored.source && !!stored.referrerDomain };
    const key = JSON.stringify(row);
    const existing = sources.get(key);
    if (existing) add(existing, totals); else sources.set(key, { ...row, ...totals });
  }
  const ranked = [...sources.values()].sort((a, b) => b.revenueMinor - a.revenueMinor || b.orders - a.orders
    || JSON.stringify([a.source, a.medium, a.campaign]).localeCompare(JSON.stringify([b.source, b.medium, b.campaign])));
  const other = empty();
  for (const row of ranked.slice(listed)) add(other, row);
  return { rows: ranked.slice(0, listed), other: { ...other, sources: Math.max(0, ranked.length - listed) }, unrecorded };
}
