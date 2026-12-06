import { couponExclusionsSchema, couponRecordSchema, couponDeleteSchema, couponSaveSchema, couponScopeSchema, noCouponExclusions, publicCouponSchema,
  type CouponExclusions, type CouponRecord, type CouponScope, type Quote } from '@almina/contracts';
import { ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { HttpError } from '../../errors.js';

type StoredCoupon = Omit<CouponRecord, 'code'> & { _id: string; updatedBy: string; updatedAt: Date; deletedAt?: Date };
const coupons = (db: Db) => db.collection<StoredCoupon>('checkout_coupons');
type CustomerUse = { _id: string; code: string; customerId: string; count: number; updatedAt: Date };
const customerUses = (db: Db) => db.collection<CustomerUse>('coupon_customer_uses');
const options = { maxTimeMS: 3000 };
const useKey = (code: string, customerId: string) => code + ':' + customerId;

function record({ _id, updatedBy: _actor, updatedAt: _time, deletedAt: _deleted, ...rules }: StoredCoupon) {
  void _actor; void _time; void _deleted;
  return couponRecordSchema.parse({ ...rules, code: _id });
}

export async function listCoupons(db: Db, after?: string) {
  const rows = await coupons(db).find({ deletedAt: { $exists: false }, ...(after ? { _id: { $gt: after } } : {}) }, options).sort({ _id: 1 }).limit(51).toArray();
  return { items: rows.slice(0, 50).map(record), next: rows.length > 50 ? rows[49]!._id : null };
}

/** The coupon write and its before/after audit entry commit together. */
export async function saveCoupon(db: Db, raw: unknown, actor: string) {
  const parsed = couponSaveSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const { code, revision, ...rules } = parsed.data;
  const update = { ...rules, updatedBy: actor, updatedAt: new Date() };
  const session = db.client.startSession();
  let saved: StoredCoupon | undefined;
  try {
    await session.withTransaction(async () => {
      const collection = coupons(db);
      const before = await collection.findOne({ _id: code }, { ...options, session });
      if (revision === 0) {
        if (before) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
        saved = { _id: code, ...update, revision: 1, uses: 0 };
        await collection.insertOne({ ...saved }, { session });
      } else {
        const next = await collection.findOneAndUpdate({ _id: code, revision, deletedAt: { $exists: false } },
          { $set: update, $inc: { revision: 1 } }, { ...options, session, returnDocument: 'after', includeResultMetadata: false });
        if (!next) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
        saved = next;
      }
      await db.collection('coupon_audit').insertOne({ code, actor, action: revision === 0 ? 'create' : 'update', before, after: saved, createdAt: update.updatedAt }, { session });
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
    throw error;
  } finally { await session.endSession(); }
  return record(saved!);
}

/** A deleted coupon stays stored, switched off: orders and use counts refer to its code, so the code is never reused
 *  and nothing already placed changes. */
export async function deleteCoupon(db: Db, raw: unknown, actor: string) {
  const parsed = couponDeleteSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const { code, revision } = parsed.data;
  const now = new Date();
  const session = db.client.startSession();
  try {
    await session.withTransaction(async () => {
      const collection = coupons(db);
      const before = await collection.findOne({ _id: code }, { ...options, session });
      const after = await collection.findOneAndUpdate({ _id: code, revision, deletedAt: { $exists: false } },
        { $set: { enabled: false, listed: false, deletedAt: now, updatedBy: actor, updatedAt: now }, $inc: { revision: 1 } },
        { ...options, session, returnDocument: 'after', includeResultMetadata: false });
      if (!after) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
      await db.collection('coupon_audit').insertOne({ code, actor, action: 'delete', before, after, createdAt: now }, { session });
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
  } finally { await session.endSession(); }
  return { code };
}

function liveFilter(code: string) {
  const now = new Date().toISOString();
  return {
    _id: code, enabled: true,
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      { $or: [{ maximumUses: null }, { $expr: { $lt: ['$uses', '$maximumUses'] } }] },
    ],
  };
}

type CouponRules = { scope?: unknown; exclude?: unknown; excludeSaleItems?: unknown };
const lower = (values: string[]) => new Set(values.map(value => value.toLowerCase()));
const text = (value: unknown) => String(value ?? '').toLowerCase();

/** The stored rules. A row without a valid scope (legacy, or hand-edited) is treated as "all", as before. Unreadable
 *  exclusions stop the coupon instead: ignoring them would discount more than staff allowed. */
function rulesOf(coupon: CouponRules) {
  const scope = couponScopeSchema.safeParse(coupon.scope ?? { type: 'all' });
  const exclude = couponExclusionsSchema.safeParse(coupon.exclude ?? noCouponExclusions());
  if (!exclude.success) throw new HttpError(409, 'COUPON_UNAVAILABLE');
  return { scope: scope.success ? scope.data : { type: 'all' } as CouponScope, exclude: exclude.data, excludeSaleItems: coupon.excludeSaleItems === true };
}

type Places = { sections: Set<string>; subcategories: Set<string>; mains: Set<string> };
function placesOf(product: Document, allPlaces: boolean, mainOf: ReadonlyMap<string, string>): Places {
  const rows: Document[] = [product, ...(allPlaces && Array.isArray(product.placements) ? product.placements as Document[] : [])];
  const sections = new Set(rows.map(row => text(row.category)).filter(Boolean));
  return { sections, subcategories: new Set(rows.map(row => text(row.subcategory)).filter(Boolean)),
    mains: new Set([...sections].flatMap(section => mainOf.get(section) ?? [])) };
}
const overlaps = (wanted: string[], present: Set<string>) => wanted.some(id => present.has(id.toLowerCase()));
const inCategories = (rule: Pick<CouponExclusions, 'categoryIds' | 'mainCategoryIds' | 'subcategoryIds'>, places: Places) =>
  overlaps(rule.categoryIds, places.sections) || overlaps(rule.subcategoryIds, places.subcategories) || overlaps(rule.mainCategoryIds, places.mains);
const onOffer = (product: Document) => product.sale === true && Number(product.salePrice) < Number(product.price);

/** Product ids a coupon may discount: reviewed general-sale products, narrowed by the scope, minus exclusions and,
 *  when the coupon says so, products already on offer. `mainOf` maps a section id to its main category id. */
export function eligibleProductIds(coupon: CouponRules, products: Document[], mainOf: ReadonlyMap<string, string> = new Map()) {
  const { scope, exclude, excludeSaleItems } = rulesOf(coupon);
  const included = (product: Document) => scope.type === 'all' ? true
    : scope.type === 'products' ? lower(scope.productIds).has(text(product._id))
      : inCategories(scope, placesOf(product, scope.allPlaces, mainOf));
  const excluded = (product: Document) => lower(exclude.productIds).has(text(product._id))
    || inCategories(exclude, placesOf(product, true, mainOf)) || (excludeSaleItems && onOffer(product));
  return new Set(products.filter(product => product.productType === 'general' && product.contentReviewed === true && included(product) && !excluded(product))
    .map(product => String(product._id)));
}

async function mainCategoryMap(db: Db, products: Document[], session?: ClientSession) {
  const ids = new Set(products.flatMap(product => [product.category, ...(Array.isArray(product.placements) ? (product.placements as Document[]).map(row => row.category) : [])])
    .map(text).filter(value => /^[a-f0-9]{24}$/.test(value)));
  const rows = await db.collection('categories').find({ _id: { $in: [...ids].map(value => new ObjectId(value)) } },
    { ...options, ...(session ? { session } : {}), projection: { mainCategory: 1 } }).toArray();
  return new Map(rows.flatMap(row => row.mainCategory ? [[text(row._id), text(row.mainCategory)] as const] : []));
}

export async function couponAllocation(db: Db, code: string, products: Document[], lines: Quote['lines'], customerId: string, session?: ClientSession) {
  const query = { ...options, ...(session ? { session } : {}) };
  const coupon = await coupons(db).findOne(liveFilter(code), query);
  if (!coupon) throw new HttpError(409, 'COUPON_UNAVAILABLE');
  if (typeof coupon.perCustomerLimit === 'number') {
    const used = await customerUses(db).findOne({ _id: useKey(code, customerId) }, query);
    if ((used?.count ?? 0) >= coupon.perCustomerLimit) throw new HttpError(409, 'COUPON_ALREADY_USED');
  }
  const eligible = eligibleProductIds(coupon, products, await mainCategoryMap(db, products, session));
  const candidates = lines.filter(line => eligible.has(line.productId));
  const gross = (line: Quote['lines'][number]) => BigInt(line.salePriceMinor ?? line.unitPriceMinor) * BigInt(line.quantity);
  const subtotal = candidates.reduce((sum, line) => sum + gross(line), 0n);
  if (subtotal === 0n) throw new HttpError(409, narrowed(coupon) ? 'COUPON_NOT_APPLICABLE' : 'COUPON_UNAVAILABLE');
  if (subtotal < BigInt(coupon.minimumMinor)) throw new HttpError(422, 'COUPON_MINIMUM');
  const { discount } = coupon;
  let value = discount.type === 'fixed' ? BigInt(discount.amountMinor) : (subtotal * BigInt(discount.basisPoints) + 5000n) / 10000n;
  const cap = discount.type === 'percent' && discount.capMinor !== null ? BigInt(discount.capMinor) : subtotal;
  if (value > cap) value = cap;
  if (value > subtotal) value = subtotal;
  if (value === 0n) throw new HttpError(409, 'COUPON_UNAVAILABLE');
  const allocation = new Map<string, number>();
  // Distribute rounding in stable SKU order. Each share stays within the line price.
  let accumulated = 0n;
  let distributed = 0n;
  for (const line of candidates) {
    accumulated += gross(line);
    const share = (value * accumulated) / subtotal;
    allocation.set(line.productId, Number(share - distributed));
    distributed = share;
  }
  return { allocation, discountMinor: Number(value) };
}

function scopeOf(value: unknown) {
  const parsed = couponScopeSchema.safeParse(value ?? { type: 'all' });
  return parsed.success ? parsed.data.type : 'all';
}

function hasExclusions(value: unknown) {
  const parsed = couponExclusionsSchema.safeParse(value);
  return parsed.success && Object.values(parsed.data).some(ids => ids.length > 0);
}

/** Whether the coupon's own rules can leave a basket with nothing to discount. */
const narrowed = (coupon: CouponRules) => scopeOf(coupon.scope) !== 'all' || coupon.excludeSaleItems === true || hasExclusions(coupon.exclude);

/** Visible and hidden categories at all three levels, for the admin rule picker. Archived ones are left out. */
export async function couponCategoryTree(db: Db) {
  const read = (name: string) => db.collection(name).find({ archivedAt: { $exists: false } },
    { ...options, projection: { name: 1, mainCategory: 1, category: 1 } }).sort({ position: 1, name: 1, _id: 1 }).limit(700).toArray();
  const [mains, sections, subcategories] = await Promise.all([read('main_categories'), read('categories'), read('subcategories')]);
  const row = (level: 'main' | 'section' | 'subcategory', parent: unknown) => (item: Document) =>
    ({ id: String(item._id), name: String(item.name ?? ''), level, parent: parent ? text(item[parent as string]) || null : null });
  return { items: [...mains.map(row('main', null)), ...sections.map(row('section', 'mainCategory')), ...subcategories.map(row('subcategory', 'category'))] };
}

/** Live coupons staff chose to list, newest end date first; at most 20. */
export async function listPublicCoupons(db: Db) {
  const now = new Date().toISOString();
  const rows = await coupons(db).find({
    listed: true, enabled: true,
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      { $or: [{ maximumUses: null }, { $expr: { $lt: ['$uses', '$maximumUses'] } }] },
    ],
  }, options).sort({ endsAt: 1, _id: 1 }).limit(20).toArray();
  return { items: rows.flatMap(row => {
    const parsed = publicCouponSchema.safeParse({ code: row._id, title: row.title ?? '', description: row.description ?? '', discount: row.discount,
      minimumMinor: row.minimumMinor, endsAt: row.endsAt, scope: scopeOf(row.scope),
      ...(row.excludeSaleItems === true ? { excludesSaleItems: true } : {}), ...(hasExclusions(row.exclude) ? { hasExclusions: true } : {}) });
    return parsed.success ? [parsed.data] : [];
  }) };
}

/** Counts one redemption inside the order transaction. The total limit is enforced by the guarded update; the
 *  per-customer limit by incrementing one shared counter and aborting when it passes the limit. */
export async function consumeCoupon(db: Db, session: ClientSession, code: string, customerId: string) {
  const coupon = await coupons(db).findOneAndUpdate(liveFilter(code), { $inc: { uses: 1 } }, { ...options, session, returnDocument: 'after', includeResultMetadata: false });
  if (!coupon) throw new HttpError(409, 'COUPON_UNAVAILABLE');
  const used = await customerUses(db).findOneAndUpdate({ _id: useKey(code, customerId) },
    { $inc: { count: 1 }, $set: { updatedAt: new Date() }, $setOnInsert: { code, customerId } }, { ...options, session, upsert: true, returnDocument: 'after', includeResultMetadata: false });
  if (!used || (typeof coupon.perCustomerLimit === 'number' && used.count > coupon.perCustomerLimit)) throw new HttpError(409, 'COUPON_ALREADY_USED');
}

/** Gives a redemption back once per order, however often cancellation or expiry is processed. */
export async function releaseCoupon(db: Db, session: ClientSession, order: Document) {
  const code: unknown = order.totals?.coupon?.code;
  if (typeof code !== 'string') return;
  const claimed = await db.collection('orders').updateOne({ _id: order._id, couponReleased: { $ne: true } }, { $set: { couponReleased: true } }, { ...options, session });
  if (claimed.modifiedCount !== 1) return;
  await coupons(db).updateOne({ _id: code, uses: { $gt: 0 } }, { $inc: { uses: -1 } }, { ...options, session });
  // Orders placed before sign-in was required carry no customer, and were never counted for one.
  const customerId: unknown = order.couponCustomerId;
  if (typeof customerId === 'string') await customerUses(db).updateOne({ _id: useKey(code, customerId), count: { $gt: 0 } }, { $inc: { count: -1 } }, { ...options, session });
}
