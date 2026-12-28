import { ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { pharmacyAvailabilitySchema, pharmacyListQuerySchema, pharmacyViews, storePublicationIssues, type PharmacyAvailabilityResult, type PharmacyProductList, type PharmacyView } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { readOrderRouting } from '../orders/routing.js';
import { assertProductPrice } from '../media/metadata.js';
import { baseMatch, catalogueItem, live, turnedOff } from './admin-catalogue.js';

const options = { maxTimeMS: 5000, allowDiskUse: false };
/** `pharmacyOff` marks a product a pharmacy took off sale. Only marked products can be put back by a pharmacy, so drafts and
 *  products an administrator hid stay out of reach. Products without the field were never switched here. */
const off: Document = { pharmacyOff: { $exists: true }, $or: [{ disabled: true }, { published: false }] };
const listed: Document = { $or: [live, off] };
const viewMatch: Record<PharmacyView, Document> = { all: {}, on: live, off, outofstock: { stock: { $lte: 0 } } };

/** Read again on every request: only an enabled pharmacy login may use this module, whatever else holds the `user` role. */
async function pharmacyAccount(db: Db, actor: string, session?: ClientSession): Promise<string> {
  if (!ObjectId.isValid(actor)) throw new HttpError(403, 'FORBIDDEN');
  const user = await db.collection('users').findOne({ _id: new ObjectId(actor), role: 'user', accountType: 'branch', disabled: { $ne: true } },
    { projection: { branchId: 1 }, maxTimeMS: 3000, ...(session ? { session } : {}) });
  if (typeof user?.branchId !== 'string') throw new HttpError(403, 'FORBIDDEN');
  return user.branchId;
}

/** Products on sale and products a pharmacy turned off, without prices or content. */
export async function pharmacyProducts(db: Db, raw: unknown, actor: string): Promise<PharmacyProductList> {
  await pharmacyAccount(db, actor);
  const parsed = pharmacyListQuerySchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const query = parsed.data;
  const [[result], routing, categories] = await Promise.all([
    db.collection('products').aggregate([
      { $match: { $and: [baseMatch(query), listed] } },
      { $project: { product_id: 1, name: 1, brand: 1, familyBrand: 1, category: 1, barcode: 1, stock: 1, image: 1, images: 1, cloudinaryImages: 1, disabled: 1, published: 1, active: 1, pharmacyOff: 1 } },
      { $facet: {
        items: [{ $match: viewMatch[query.view] }, { $sort: { _id: 1 } }, { $skip: query.offset }, { $limit: query.limit },
          { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'categoryDoc', pipeline: [{ $project: { name: 1 } }] } },
          { $set: { categoryName: { $first: '$categoryDoc.name' } } }, { $unset: 'categoryDoc' }],
        ...Object.fromEntries(pharmacyViews.map(view => [`view_${view}`, [{ $match: viewMatch[view] }, { $count: 'total' }]])),
      } },
    ], options).toArray(),
    readOrderRouting(db),
    db.collection('categories').find({ archivedAt: { $exists: false }, disabled: { $ne: true }, name: { $type: 'string', $ne: '' } },
      { projection: { name: 1 }, maxTimeMS: 3000 }).sort({ name: 1 }).limit(500).toArray(),
  ]);
  const counts = Object.fromEntries(pharmacyViews.map(view => [view, Number(result?.[`view_${view}`]?.[0]?.total ?? 0)])) as Record<PharmacyView, number>;
  const names = new Map(routing.branches.map(branch => [branch.id, branch.name]));
  return {
    items: ((result?.items ?? []) as Document[]).map(product => {
      const item = catalogueItem(product);
      return { id: item._id, productId: item.productId, name: item.name, brand: item.brand, category: item.category, barcode: item.barcode, stock: item.stock,
        image: item.image, available: item.live, turnedOff: item.live ? null : turnedOff(product, names) };
    }),
    total: counts[query.view], offset: query.offset, counts,
    categories: categories.map(category => ({ id: String(category._id), name: String(category.name) })),
  };
}

/** Turns a product off for the whole shop, or puts back one that a pharmacy turned off. Uses the visibility flags checkout and
 *  the storefront already obey, and the audit record every publish and hide leaves. Stock, price and review stamps are untouched. */
export async function setPharmacyAvailability(db: Db, raw: unknown, actor: string): Promise<PharmacyAvailabilityResult> {
  const parsed = pharmacyAvailabilitySchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const { id, available } = parsed.data, session = db.client.startSession();
  let changed = false;
  try {
    await session.withTransaction(async () => {
      changed = false;
      const branchId = await pharmacyAccount(db, actor, session);
      const products = db.collection('products'), product = await products.findOne({ _id: new ObjectId(id) }, { session });
      if (!product) throw new HttpError(404, 'NOT_FOUND');
      if (product.archivedAt) throw new HttpError(409, 'PRODUCT_UNAVAILABLE');
      const shown = product.disabled !== true && product.published !== false && product.active !== false;
      if (shown === available) { if (!shown && !product.pharmacyOff) throw new HttpError(409, 'PRODUCT_UNAVAILABLE'); return; }
      if (available) {
        // A draft, or hidden by an administrator: not a pharmacy's to publish.
        if (!product.pharmacyOff || product.active === false) throw new HttpError(409, 'PRODUCT_UNAVAILABLE');
        // The record may have changed while it was off. The same rules as the administrator's single switch.
        // A price or offer that cannot be charged needs an administrator, not another attempt.
        try { assertProductPrice(product); } catch { throw new HttpError(409, 'CATALOG_REVIEW_REQUIRED'); }
        if (product.productType === 'prescription' || (product.catalogManaged === true && storePublicationIssues(product).length)) throw new HttpError(409, 'CATALOG_REVIEW_REQUIRED');
      }
      const now = new Date(), fields = { disabled: !available, published: available };
      await products.updateOne({ _id: product._id }, available ? { $set: fields, $unset: { pharmacyOff: '' } } : { $set: { ...fields, pharmacyOff: { branchId, actor, at: now } } }, { session });
      await db.collection('catalog_audit').insertOne({ entityId: product._id, collection: 'products', actor, before: { disabled: product.disabled, published: product.published }, after: fields,
        reason: available ? 'Turned on by a pharmacy' : 'Turned off by a pharmacy', branchId, createdAt: now }, { session });
      changed = true;
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return { id, available, changed };
  } finally { await session.endSession(); }
}
