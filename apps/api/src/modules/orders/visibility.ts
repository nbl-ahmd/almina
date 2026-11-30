import type { Document, Filter } from 'mongodb';

/** An online card payment is only a stock reservation until Stripe confirms the money. Staff screens and sales figures
 *  read orders through this condition, so an unpaid, abandoned or expired payment never appears as an order. Payment,
 *  stock release and authorization code must keep seeing every record, so it does not belong in `orderFilter`. */
export const placedOrderFilter: Document = { $or: [
  { 'payment.provider': { $ne: 'stripe' } },
  { 'payment.paidAt': { $exists: true } },
  { 'payment.state': { $in: ['paid', 'partially_refunded', 'refund_pending', 'refunded', 'disputed'] } },
] };

/** Adds the condition to a staff query, leaving its scope fields where they are and keeping any `$and` it already has. */
export function placedOnly(filter: Filter<Document>): Filter<Document> {
  return { ...filter, $and: [...(filter.$and ?? []), placedOrderFilter] };
}
