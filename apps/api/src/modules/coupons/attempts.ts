import type { Db, Document } from 'mongodb';
import { HttpError } from '../../errors.js';

const windowMs = 15 * 60 * 1000;
export const couponAttemptLimit = 10;
const rows = (db: Db) => db.collection<Document & { _id: string }>('customer_auth_limits');
const key = (customerId: string, now: number) => 'coupon:' + customerId + ':' + Math.floor(now / windowMs);

/** Slows code guessing: after 10 unavailable codes in 15 minutes an account cannot try another until the window ends.
 *  Only failures count, so the cart can re-check a working code after every basket change. The shared
 *  `customer_auth_limits` collection already expires its rows. */
export async function assertCouponAttempts(db: Db, customerId: string) {
  if (((await rows(db).findOne({ _id: key(customerId, Date.now()) }, { maxTimeMS: 3000 }))?.count ?? 0) >= couponAttemptLimit) throw new HttpError(429, 'RATE_LIMITED');
}

/** Written outside any order transaction, so an aborted checkout still counts. */
export async function recordCouponFailure(db: Db, customerId: string, error: unknown) {
  if (!(error instanceof HttpError) || error.code !== 'COUPON_UNAVAILABLE') return;
  const now = Date.now();
  await rows(db).updateOne({ _id: key(customerId, now) }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now + windowMs) } }, { upsert: true });
}

export async function guardCouponAttempts<T>(db: Db, customerId: string, work: () => Promise<T>) {
  await assertCouponAttempts(db, customerId);
  try { return await work(); }
  catch (error) { await recordCouponFailure(db, customerId, error); throw error; }
}
