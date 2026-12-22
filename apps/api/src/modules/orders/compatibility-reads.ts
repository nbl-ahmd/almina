import { branchOrderFilter, readOrderRouting, presentRouting, addressReviewScope } from './routing.js';
import { z } from 'zod';
import { ObjectId, type Db, type Document, type Filter } from 'mongodb';
import { orderStatusSchema, phoneSearchVariants, cleanPhone, type Staff } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { queryOptions } from '../../database.js';
import { orderFilter } from './repository.js';
import { orderDetailProjection } from './dto.js';
import { orderFulfilment } from './adjustment.js';
import { legacyOrderDto } from './legacy-dto.js';
import { placedOnly, placedOrderFilter } from './visibility.js';
const integer = z.string().regex(/^\d{1,5}$/).transform(Number);
const querySchema = z.object({ limit: integer.pipe(z.number().int().min(1).max(100)).optional(), offset: integer.pipe(z.number().int().min(0).max(10000)).optional(),
  status: orderStatusSchema.optional(), review: z.literal('1').optional(),
  // Find one order by its number (OD1234) or by the customer's mobile. Exact matches only, so it stays an indexed lookup.
  q: z.string().trim().min(3).max(40).optional(),
  // Administrators only: orders received by one branch.
  branch: z.uuid().optional() }).strict();
export function retainedOrderQuery(raw: unknown) {
  const value = querySchema.safeParse(raw); if (!value.success) throw new HttpError(400, 'INVALID_REQUEST');
  return { limit: value.data.limit ?? 25, offset: value.data.offset ?? 0, status: value.data.status, ...(value.data.review ? { review: true } : {}), ...(value.data.q ? { q: value.data.q } : {}), ...(value.data.branch ? { branch: value.data.branch } : {}) };
}
export function retainedOrderFilter(raw: unknown, staff: Staff) {
  const page = retainedOrderQuery(raw), scope = orderFilter({ limit: 1 }, staff);
  const fallback: Filter<Document> = page.status === 'pending' ? { dispatched: { $ne: true }, canceled: { $ne: true } }
    : page.status === 'dispatched' ? { dispatched: true, canceled: { $ne: true } }
    : page.status === 'cancelled' ? { canceled: true, dispatched: { $ne: true } } : { _id: { $in: [] } };
  const filter: Filter<Document> = { ...scope, ...(page.status ? { $or: [{ status: page.status }, { status: { $exists: false }, ...fallback }] } : {}) };
  return { page, filter };
}
/** Extra narrowing for the staff list. Never widens access: it is AND-ed with the staff member's own scope. */
export function orderSearchFilters(page: { q?: string; branch?: string }, staff: Staff): Filter<Document>[] {
  const extra: Filter<Document>[] = [];
  if (page.q) {
    const text = page.q.trim(), digits = cleanPhone(text).replace(/[^\d+]/g, '');
    const number = /^(od)?\d{1,12}$/i.test(text) ? 'OD' + text.replace(/^od/i, '') : null;
    extra.push({ $or: [...(number ? [{ orderId: number }] : []), ...(digits.length >= 7 ? [{ 'customer.mobile': { $in: phoneSearchVariants(digits) } }] : []), ...(!number && digits.length < 7 ? [{ _id: { $in: [] } }] : [])] });
  }
  if (page.branch) {
    if (staff.role !== 'admin') throw new HttpError(403, 'FORBIDDEN');
    extra.push({ $or: [{ 'branchRouting.branchId': page.branch }, { 'deliveryAssignment.branchId': page.branch }] });
  }
  return extra;
}
export async function retainedOrderCounts(db: Db, raw: unknown, staff: Staff): Promise<Record<'pending' | 'confirmed' | 'packed' | 'dispatched' | 'review', number>> {
  if (!z.object({}).strict().safeParse(raw).success) throw new HttpError(400, 'INVALID_REQUEST');
  const access = await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff));
  const counts = { pending: 0, confirmed: 0, packed: 0, dispatched: 0, review: 0 };
  for (const status of ['pending', 'confirmed', 'packed', 'dispatched'] as const) {
    const { filter } = retainedOrderFilter({ status }, staff); const { ['customer.city']: _city, ...rest } = filter; void _city;
    counts[status] = await db.collection('orders').countDocuments({ $and: [access, rest, placedOrderFilter] }, { ...queryOptions, limit: 1000 });
  }
  const { filter: all } = retainedOrderFilter({}, staff); const { ['customer.city']: _all, ...rest } = all; void _all;
  counts.review = staff.role === 'admin' ? await db.collection('orders').countDocuments({ $and: [access, rest, placedOrderFilter, addressReviewScope(), { status: { $in: ['pending', 'confirmed', 'packed'] } }] }, { ...queryOptions, limit: 1000 }) : 0;
  return counts;
}
async function compatibilityViews(db: Db, orders: Document[]) {
  // Immutable v2 lines never read mutable catalog prices. Legacy values are explicitly a present-day compatibility fallback.
  const ids = new Set<string>();
  for (const order of orders) if (!(order.schemaVersion === 2 && Array.isArray(order.lines)) && Array.isArray(order.cartItems)) for (const item of order.cartItems) {
    if (/^[a-f0-9]{24}$/i.test(String(item?._id))) ids.add(String(item._id));
    if (ids.size > 10000) throw new HttpError(503, 'SERVICE_UNAVAILABLE'); // Fail rather than silently truncate a historical order.
  }
  const products = ids.size ? await db.collection('products').find({ _id: { $in: [...ids].map(id => new ObjectId(id)) } }, { ...queryOptions,
    projection: { _id: 1, product_id: 1, name: 1, barcode: 1, price: 1, sale: 1, salePrice: 1, vat: 1, stock: 1,
      salePercent: 1, saleBadge: 1, saleType: 1, featured: 1, disabled: 1, published: 1,
      image: 1, images: 1, cloudinaryImages: 1, gdriveFileId: 1, gdriveFileIds: 1, category: 1 } }).limit(ids.size).toArray() : [];
  const categoryIds = [...new Set(products.map(product => String(product.category)).filter(id => /^[a-f0-9]{24}$/i.test(id)))];
  const categories = categoryIds.length ? await db.collection('categories').find({ _id: { $in: categoryIds.map(id => new ObjectId(id)) } },
    { ...queryOptions, projection: { _id: 1, name: 1, image: 1, color: 1 } }).limit(categoryIds.length).toArray() : [];
  const categoryById = new Map(categories.map(category => [String(category._id), category]));
  const productById = new Map(products.map(product => [String(product._id), { ...product, category: categoryById.get(String(product.category)) ?? null }]));
  return orders.map(order => legacyOrderDto({ ...order, cartItems: order.schemaVersion === 2 && Array.isArray(order.lines) ? order.cartItems : (Array.isArray(order.cartItems) ? order.cartItems : []).map(item => ({
    _id: productById.get(String(item?._id)) ?? item?._id ?? null, quantity: item?.quantity,
  })) }));
}
/** Staff pick by sight, so recorded lines get the product's current pictures and nothing else from the catalogue:
 *  names and amounts stay as ordered. A product that no longer exists has no picture, and an unreadable catalogue
 *  never stops the order itself from opening. */
async function withLinePhotos(db: Db, order: Document): Promise<Document> {
  if (!order.snapshotAvailable) return order; // Historical lines already carry the current product.
  const ids = [...new Set<string>(order.cartItems.map((item: Document) => String(item._id._id)))].filter(id => /^[a-f0-9]{24}$/i.test(id));
  if (!ids.length) return order;
  let products: Document[];
  try {
    products = await db.collection('products').find({ _id: { $in: ids.map(id => new ObjectId(id)) } },
      { ...queryOptions, projection: { _id: 1, image: 1, images: 1, cloudinaryImages: 1 } }).limit(ids.length).toArray();
  } catch { return order; }
  const photos = new Map(products.map(({ _id, ...pictures }) => [String(_id), pictures]));
  return { ...order, cartItems: order.cartItems.map((item: Document) => ({ ...item, _id: { ...item._id, ...photos.get(String(item._id._id)) } })) };
}
/** Each step an order went through and who took it, by the name on their account (a store account names the store). Unknown or
 *  unreadable names simply stay blank: the order still opens. */
async function withHistory(db: Db, stored: Document, order: Document): Promise<Document> {
  try {
    const steps = (Array.isArray(stored.statusHistory) ? stored.statusHistory as Document[] : []).filter(step => typeof step?.status === 'string' && step.at instanceof Date).slice(-20);
    if (!steps.length) return order;
    const ids = [...new Set(steps.map(step => String(step.actorId ?? '')))].filter(value => /^[a-f0-9]{24}$/i.test(value));
    const people = ids.length ? await db.collection('users').find({ _id: { $in: ids.map(value => new ObjectId(value)) } }, { ...queryOptions, projection: { name: 1 } }).limit(ids.length).toArray() : [];
    const names = new Map(people.map(person => [String(person._id), typeof person.name === 'string' ? person.name.slice(0, 100) : null]));
    return { ...order, history: steps.map(step => ({ status: step.status, at: step.at.toISOString(),
      ...(names.get(String(step.actorId)) ? { by: names.get(String(step.actorId)) } : {}), ...(typeof step.handledBy === 'string' ? { handledBy: step.handledBy.slice(0, 60) } : {}), ...(typeof step.source === 'string' && /^[a-z_]{1,20}$/.test(step.source) ? { via: step.source } : {}) })) };
  } catch { return order; }
}
/** The stored decision is presented as `routing`; the raw stamp (with its trace) stays server-side. */
function withRouting(order: Document, policy: Awaited<ReturnType<typeof readOrderRouting>>): Document {
  const { branchRouting: _stamp, ...rest } = order; void _stamp;
  return { ...rest, routing: presentRouting(order, policy) };
}
export async function retainedOrderList(db: Db, raw: unknown, staff: Staff): Promise<Document[]> {
  const { page, filter } = retainedOrderFilter(raw, staff);
  const { ['customer.city']: _city, ...rest } = filter; void _city;
  const access = await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff));
  const scoped = { $and: [access, rest, placedOrderFilter, ...(page.review ? [addressReviewScope()] : []), ...orderSearchFilters(page, staff)] };
  const docs = await db.collection('orders').find(scoped, { ...queryOptions, projection: orderDetailProjection })
    .sort({ createdAt: -1, _id: -1 }).skip(page.offset).limit(page.limit).toArray();
  const policy = await readOrderRouting(db);
  return (await compatibilityViews(db, docs)).map(order => withRouting(order, policy));
}
export async function retainedOrderDetail(db: Db, value: unknown, raw: unknown, staff: Staff): Promise<Document> {
  if (!z.object({}).strict().safeParse(raw).success || !z.string().regex(/^[a-f0-9]{24}$/i).safeParse(value).success) throw new HttpError(400, 'INVALID_REQUEST');
  const doc = await db.collection('orders').findOne(placedOnly({ ...await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff)), _id: new ObjectId(String(value)) }), { ...queryOptions, projection: { ...orderDetailProjection, statusHistory: 1 } });
  if (!doc) throw new HttpError(404, 'NOT_FOUND');
  const fulfilment = orderFulfilment(doc);
  return { ...withRouting(await withHistory(db, doc, await withLinePhotos(db, (await compatibilityViews(db, [doc]))[0]!)), await readOrderRouting(db)), ...(fulfilment ? { fulfilment } : {}) };
}
