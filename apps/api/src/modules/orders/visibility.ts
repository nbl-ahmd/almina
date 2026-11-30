import type { Document } from 'mongodb';

/** An online card payment is only a stock reservation until Stripe confirms the money. Staff screens and sales figures
 *  read orders through this condition, so an unpaid, abandoned or expired payment never appears as an order. Payment,
 *  stock release and authorization code must keep seeing every record, so it does not belong in `orderFilter`. Combine
 *  it under `$and` when the other filter has its own `$or`. */
export const placedOrderFilter: Document = { $or: [
  { 'payment.provider': { $ne: 'stripe' } },
  { 'payment.paidAt': { $exists: true } },
  { 'payment.state': { $in: ['paid', 'partially_refunded', 'refund_pending', 'refunded', 'disputed'] } },
] };
