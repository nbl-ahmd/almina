import { ObjectId, type Db, type Document, type Filter } from 'mongodb';
import { marketingAttribution, type CustomerList, type CustomerListQuery, type OrderSource } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { normalizedEmail } from './ownership.js';

const read = { maxTimeMS: 5000 };
const week = 7 * 86400000;
const iso = (value: unknown) => value instanceof Date ? value.toISOString() : null;
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : null;
/** The same rule as the order-source report: cancelled, refunded, unpaid and test orders are not purchases. */
export const placed = { schemaVersion: 2, channel: { $ne: 'wholesale' }, status: { $nin: ['cancelled', 'refunded'] }, 'payment.testMode': { $ne: true }, 'payment.state': { $nin: ['awaiting_payment', 'expired', 'refunded'] } };

/** Stored values are validated again on the way out, so an edited document cannot put anything else on screen. */
export function orderSourceView(value: unknown): OrderSource {
  const stored = marketingAttribution(value);
  return { recorded: Boolean(stored), source: stored?.source ?? null, medium: stored?.medium ?? null, campaign: stored?.campaign ?? null, referrerDomain: stored?.referrerDomain ?? null };
}

export async function readOrderSource(db: Db, id: string): Promise<OrderSource> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, 'INVALID_REQUEST');
  const order = await db.collection('orders').findOne({ _id: new ObjectId(id) }, { ...read, projection: { marketingAttribution: 1 } });
  if (!order) throw new HttpError(404, 'NOT_FOUND');
  return orderSourceView(order.marketingAttribution);
}

/** Everyone who has signed in, latest first, with what they have bought. Read only; sign-in secrets and addresses are never selected. */
export async function readCustomers(db: Db, query: CustomerListQuery, now = new Date()): Promise<CustomerList> {
  const customers = db.collection('customers'), orders = db.collection('orders'), since = new Date(now.getTime() - week);
  const filters: Filter<Document>[] = [{ disabled: { $ne: true } }];
  if (query.q) {
    const like = { $regex: query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filters.push({ $or: [{ email: like }, { name: like }, { mobile: like }] });
  }
  if (query.show === 'offers') filters.push({ $or: [{ marketingEmail: true }, { marketingWhatsapp: true }] });
  if (query.show === 'ordered' || query.show === 'no-order') {
    const buyers = (await orders.distinct('customerEmailKey', placed, read)).filter((value): value is string => typeof value === 'string');
    filters.push({ email: query.show === 'ordered' ? { $in: buyers } : { $nin: buyers } });
  }
  const count = (filter: Filter<Document>) => customers.countDocuments({ disabled: { $ne: true }, ...filter }, read);
  const [rows, total, newThisWeek, signedInThisWeek, emailOffers, whatsappOffers, waitingReminders] = await Promise.all([
    customers.find({ $and: filters }, { ...read, projection: { name: 1, email: 1, mobile: 1, provider: 1, googleSub: 1, createdAt: 1, lastLoginAt: 1, marketingEmail: 1, marketingWhatsapp: 1 } })
      .sort({ lastLoginAt: -1, _id: -1 }).skip(query.offset).limit(query.limit).toArray(),
    count({}), count({ createdAt: { $gte: since } }), count({ lastLoginAt: { $gte: since } }), count({ marketingEmail: true }), count({ marketingWhatsapp: true }),
    db.collection('customer_reminders').countDocuments({ state: 'waiting', expiresAt: { $gt: now } }, read),
  ]);
  const keys = rows.map(row => normalizedEmail(String(row.email ?? '')));
  const bought = new Map((await orders.aggregate<Document>([
    { $match: { ...placed, customerEmailKey: { $in: keys } } }, { $sort: { _id: 1 } },
    { $group: { _id: '$customerEmailKey', orders: { $sum: 1 }, spent: { $sum: { $ifNull: ['$totals.totalMinor', 0] } }, last: { $last: '$createdAt' }, source: { $last: '$marketingAttribution' } } },
  ], read).toArray()).map(row => [String(row._id), row]));
  return {
    summary: { customers: total, newThisWeek, signedInThisWeek, emailOffers, whatsappOffers, waitingReminders },
    items: rows.map((row, index) => {
      const history = bought.get(keys[index]!);
      return { id: String(row._id), name: text(row.name), email: String(row.email ?? ''), mobile: text(row.mobile), provider: row.googleSub ? 'google' as const : row.provider === 'google' || row.provider === 'email' ? row.provider : null,
        createdAt: iso(row.createdAt), lastLoginAt: iso(row.lastLoginAt), emailOffers: row.marketingEmail === true, whatsappOffers: row.marketingWhatsapp === true,
        orders: Number(history?.orders ?? 0), spentMinor: Math.round(Number(history?.spent ?? 0)), lastOrderAt: iso(history?.last), lastOrderSource: history ? orderSourceView(history.source) : null };
    }),
  };
}
