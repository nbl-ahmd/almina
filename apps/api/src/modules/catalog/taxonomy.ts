import {
  placementEditSchema, productPlacementLimit, type ProductPlacement,
  mainCategoryCreateSchema, mainCategoryUpdateSchema, sectionCreateSchema, sectionUpdateSchema,
  subcategoryAssignSchema, subcategoryCreateSchema, subcategoryUpdateSchema, taxonomyImageRemoveSchema, taxonomyOrderSchema,
  productMoveSchema, productMoveUndoSchema, taxonomySeoUpdateSchema, type ProductMoveResult,
  type SubcategoryAssignResult, type Taxonomy, type TaxonomyConflictCode,
} from '@almina/contracts';
import { ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import type { z } from 'zod';
import { HttpError } from '../../errors.js';
import { recordMediaHistory } from '../media/retention.js';
import { retailAudienceFilter } from './audience.js';
import { starterTreeVersion } from './starter-tree-plan.js';

/** The storefront hierarchy: main category (`main_categories`) › section (`categories`) › subcategory (`subcategories`).
 *  Every field added here is optional, so records written before this existed read as sections in no main category. */
const options = { maxTimeMS: 3000 };
const live = { archivedAt: { $exists: false } };
const shown = { ...live, disabled: { $ne: true } };
const mains = 'main_categories';
const subs = 'subcategories';
/** One record per applied starter tree: what the shop held before it, and how far it got. */
export const starterSeeds = 'category_tree_seeds';
type Lock = Document & { _id: string };
/** The placeholder picture every category starts with. */
export const defaultCategoryArtwork = { color: '198, 229, 214', image: '305dd291-e32e-4d7f-9abb-aae212c434a4.webp', gdriveFileId: '1cQnD6nDQ7Qge0LplEP22vuVTjtphlkoL' };

function parse<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const result = schema.safeParse(raw);
  if (!result.success) throw new HttpError(400, 'INVALID_REQUEST');
  return result.data;
}
function objectId(value: string) {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw new HttpError(400, 'INVALID_REQUEST');
  return new ObjectId(value);
}
const conflict = (code: TaxonomyConflictCode) => new HttpError(409, code);

/** Every change to the hierarchy runs in one transaction that first writes the same lock record. Two administrators cannot
 *  interleave, for example by moving a section into a main category while another is hiding it. */
export async function taxonomyTransaction<T>(db: Db, actor: string, run: (session: ClientSession) => Promise<T>): Promise<T> {
  if (!ObjectId.isValid(actor)) throw new HttpError(400, 'INVALID_REQUEST');
  const session = db.client.startSession();
  let result: { value: T } | undefined;
  try {
    await session.withTransaction(async () => {
      await db.collection<Lock>('taxonomy_state').updateOne({ _id: 'tree' }, { $inc: { revision: 1 } }, { session, upsert: true });
      result = { value: await run(session) };
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } finally { await session.endSession(); }
  if (!result) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
  return result.value;
}
function audit(db: Db, session: ClientSession, collection: string, entityId: ObjectId, actor: string, reason: string, before: Document, after: Document) {
  return db.collection('catalog_audit').insertOne({ entityId, collection, actor, before, after, reason, createdAt: new Date() }, { session });
}
const literal = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function assertNameFree(db: Db, session: ClientSession, collection: string, name: string, scope: Document, except?: ObjectId) {
  const found = await db.collection(collection).findOne({ ...scope, ...live, ...(except ? { _id: { $ne: except } } : {}),
    name: { $regex: `^\\s*${literal(name)}\\s*$`, $options: 'i' } }, { session, projection: { _id: 1 } });
  if (found) throw conflict('TAXONOMY_NAME_TAKEN');
}
async function nextPosition(db: Db, session: ClientSession, collection: string, scope: Document) {
  const [row] = await db.collection(collection).aggregate<{ position: number }>([{ $match: { ...scope, ...live, position: { $type: 'number' } } },
    { $sort: { position: -1 } }, { $limit: 1 }, { $project: { position: 1 } }], { session }).toArray();
  return row ? row.position + 1 : undefined;
}
async function existing(db: Db, session: ClientSession, collection: string, id: ObjectId) {
  const document = await db.collection(collection).findOne({ _id: id, ...live }, { session });
  if (!document) throw new HttpError(404, 'NOT_FOUND');
  return document;
}
/** Splits wanted values into `$set` and `$unset`; `undefined` leaves a field alone and an empty string removes it. */
function changes(values: Record<string, unknown>) {
  const set: Document = {}, unset: Document = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (value === '') unset[key] = ''; else set[key] = value;
  }
  return { set, unset, update: { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) } };
}

// ---------------------------------------------------------------- reads

/** The suggested hierarchy is offered to a shop with no main category, and again while a started run is unfinished. */
export async function starterOffered(db: Db): Promise<boolean> {
  const seed = await db.collection<Lock>(starterSeeds).findOne({ _id: starterTreeVersion }, { ...options, projection: { completedAt: 1 } });
  if (seed) return !seed.completedAt;
  return !await db.collection(mains).findOne(live, { ...options, projection: { _id: 1 } });
}

const mainProjection = { _id: 1, name: 1, nameAr: 1, position: 1, disabled: 1, iconImage: 1, bannerImage: 1, seo: 1 };
const sectionProjection = { _id: 1, name: 1, nameAr: 1, mainCategory: 1, position: 1, disabled: 1, image: 1, cloudinaryImages: 1, seo: 1 };
const subProjection = { _id: 1, category: 1, name: 1, nameAr: 1, position: 1, disabled: 1, cloudinaryImages: 1, seo: 1 };
const byOrder = (left: Document, right: Document) => (left.position ?? Number.MAX_SAFE_INTEGER) - (right.position ?? Number.MAX_SAFE_INTEGER)
  || String(left.name).localeCompare(String(right.name)) || String(left._id).localeCompare(String(right._id));
/** Recognised by shape: the database handle may come from another copy of the driver than this bundle, where
 *  `instanceof` would fail. */
const isObjectId = (value: unknown): value is ObjectId => Boolean(value) && (value as { _bsontype?: unknown })._bsontype === 'ObjectId';
const stringIds = (document: Document) => Object.fromEntries(Object.entries(document).map(([key, value]) => [key, isObjectId(value) ? String(value) : value]));

/** Shoppers get visible records only. Staff also get hidden ones. Counting products reads the whole catalogue, so staff
 *  ask for it only where the numbers are shown. */
export async function readTaxonomy(db: Db, staff = false, withCounts = false): Promise<Taxonomy> {
  const filter = staff ? live : shown;
  const [main, sections, subcategories] = await Promise.all([
    db.collection(mains).find(filter, { ...options, projection: mainProjection }).limit(200).toArray(),
    db.collection('categories').find(filter, { ...options, projection: { ...sectionProjection, ...(staff ? { hiddenWithMain: 1 } : {}) } }).limit(1000).toArray(),
    db.collection(subs).find(filter, { ...options, projection: subProjection }).limit(2000).toArray(),
  ]);
  const sectionIds = new Set(sections.map(section => String(section._id)));
  const mainIds = new Set(main.map(item => String(item._id)));
  const counted = staff && withCounts;
  // Each product counts once per section and once per subcategory, however many of its places fall in the same one.
  const sectionCounts = new Map<string, number>(), unassignedCounts = new Map<string, number>(), subcategoryCounts = new Map<string, number>();
  if (counted) {
    const keys = (field: 'category' | 'subcategory'): Document[] => [
      { $match: live },
      { $project: { _k: { $setUnion: [{ $cond: [{ $gt: [`$${field}`, null] }, [`$${field}`], []] }, { $ifNull: [`$placements.${field}`, []] }] } } },
      { $unwind: '$_k' }, { $group: { _id: '$_k', count: { $sum: 1 } } },
    ];
    const [bySection, bySubcategory] = await Promise.all((['category', 'subcategory'] as const).map(field =>
      db.collection('products').aggregate<{ _id: unknown; count: number }>(keys(field), { maxTimeMS: 5000, allowDiskUse: false }).toArray()));
    for (const row of await db.collection('products').aggregate<{ _id: unknown; count: number }>([{ $match: { ...live, subcategory: null } },
      { $group: { _id: '$category', count: { $sum: 1 } } }], { maxTimeMS: 5000, allowDiskUse: false }).toArray()) unassignedCounts.set(String(row._id), row.count);
    for (const row of bySection!) sectionCounts.set(String(row._id), row.count);
    for (const row of bySubcategory!) subcategoryCounts.set(String(row._id), row.count);
  }
  // Which sections and subcategories have something a shopper can buy, as the retail listing defines it. Marking is a
  // convenience: if this read fails, everything is offered.
  const onSale = { ...retailAudienceFilter, ...shown, published: { $ne: false }, active: { $ne: false } };
  const stocked = staff ? null : await Promise.all([
    db.collection('products').aggregate<{ _id: { category: unknown; subcategory?: unknown } }>([
      { $match: onSale }, { $group: { _id: { category: '$category', subcategory: '$subcategory' } } },
    ], { maxTimeMS: 3000, allowDiskUse: false }).toArray(),
    db.collection('products').aggregate<{ _id: { category: unknown; subcategory?: unknown } }>([
      { $match: { ...onSale, 'placements.0': { $exists: true } } }, { $unwind: '$placements' },
      { $group: { _id: { category: '$placements.category', subcategory: '$placements.subcategory' } } },
    ], { maxTimeMS: 3000, allowDiskUse: false }).toArray(),
  ]).then(([primary, extra]) => new Set([...primary, ...extra].flatMap(({ _id }) =>
    [String(_id.category), `${String(_id.category)}:${String(_id.subcategory)}`]))).catch(() => null);
  const nothingIn = (key: string) => stocked !== null && !stocked.has(key) ? { empty: true } : {};
  return {
    ...(counted ? { starterAvailable: await starterOffered(db) } : {}),
    mainCategories: main.sort(byOrder).map(item => ({ ...stringIds(item), ...(staff ? { sectionCount: sections.filter(section => String(section.mainCategory) === String(item._id)).length } : {}) })),
    // A reference to a hidden or removed main category is not shown, so such a section is listed as unplaced.
    sections: sections.sort(byOrder).map(section => {
      const { mainCategory, ...rest } = stringIds(section);
      return { ...rest, ...(typeof mainCategory === 'string' && mainIds.has(mainCategory) ? { mainCategory } : {}), ...(counted ? { productCount: sectionCounts.get(String(section._id)) ?? 0, unassignedCount: unassignedCounts.get(String(section._id)) ?? 0 } : {}), ...nothingIn(String(section._id)) };
    }),
    subcategories: subcategories.filter(item => sectionIds.has(String(item.category))).sort(byOrder)
      .map(item => ({ ...stringIds(item), ...(counted ? { productCount: subcategoryCounts.get(String(item._id)) ?? 0 } : {}),
        ...nothingIn(`${String(item.category)}:${String(item._id)}`) })),
  } as Taxonomy;
}

/** The sections a main category lists products from. Shoppers get none from a hidden or archived section. */
export async function mainCategorySections(db: Db, main: string, staff = false): Promise<ObjectId[]> {
  const rows = await db.collection('categories').find({ mainCategory: objectId(main), ...(staff ? live : shown) }, { ...options, projection: { _id: 1 } }).limit(1000).toArray();
  return rows.map(row => row._id);
}

// ---------------------------------------------------------------- main categories

export async function createMainCategory(db: Db, raw: unknown, actor: string) {
  const input = parse(mainCategoryCreateSchema, raw);
  return taxonomyTransaction(db, actor, async session => {
    await assertNameFree(db, session, mains, input.name, {});
    const position = await nextPosition(db, session, mains, {});
    const document = { _id: new ObjectId(), name: input.name, ...(input.nameAr ? { nameAr: input.nameAr } : {}),
      ...(position === undefined ? {} : { position }), disabled: false, createdAt: new Date() };
    await db.collection(mains).insertOne(document, { session });
    await audit(db, session, mains, document._id, actor, 'Create main category', {}, { name: document.name });
    return { _id: document._id.toHexString() };
  });
}
/** Hiding a main category also hides its visible sections, and with them their products, through the ordinary category
 *  switch every storefront query already honours. Showing it again restores only the sections it hid. */
export async function updateMainCategory(db: Db, id: string, raw: unknown, actor: string) {
  const input = parse(mainCategoryUpdateSchema, raw), _id = objectId(id);
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, mains, _id);
    if (input.name !== undefined) await assertNameFree(db, session, mains, input.name, {}, _id);
    const { update, set } = changes({ name: input.name, nameAr: input.nameAr, disabled: input.hidden });
    if (!Object.keys(update).length) return { _id: id };
    await db.collection(mains).updateOne({ _id }, update, { session });
    let affected: ObjectId[] = [];
    if (input.hidden !== undefined && input.hidden !== (previous.disabled === true)) {
      const filter = input.hidden ? { mainCategory: _id, ...shown } : { mainCategory: _id, ...live, hiddenWithMain: true };
      affected = (await db.collection('categories').find(filter, { session, projection: { _id: 1 } }).toArray()).map(row => row._id);
      if (affected.length) await db.collection('categories').updateMany({ _id: { $in: affected } },
        input.hidden ? { $set: { disabled: true, hiddenWithMain: true } } : { $set: { disabled: false }, $unset: { hiddenWithMain: '' } }, { session });
    }
    await audit(db, session, mains, _id, actor, 'Update main category', { name: previous.name, disabled: previous.disabled },
      { ...set, ...(affected.length ? { sections: affected, sectionsHidden: input.hidden } : {}) });
    return { _id: id, sectionsChanged: affected.length };
  });
}
export async function archiveMainCategory(db: Db, id: string, actor: string) {
  const _id = objectId(id);
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, mains, _id);
    if (await db.collection('categories').findOne({ mainCategory: _id, ...live }, { session, projection: { _id: 1 } })) throw conflict('TAXONOMY_NOT_EMPTY');
    const fields = { archivedAt: new Date(), archivedBy: actor, disabled: true };
    await db.collection(mains).updateOne({ _id }, { $set: fields }, { session });
    await audit(db, session, mains, _id, actor, 'Archive main category', { name: previous.name }, fields);
    return { _id: id };
  });
}

// ---------------------------------------------------------------- sections

async function hiddenMain(db: Db, session: ClientSession, id: unknown) {
  return isObjectId(id) && Boolean(await db.collection(mains).findOne({ _id: id, ...live, disabled: true }, { session, projection: { _id: 1 } }));
}
/** Used by the ordinary category visibility switch: a section cannot be shown while its main category is hidden. */
export async function assertSectionCanShow(db: Db, session: ClientSession, section: Document) {
  if (await hiddenMain(db, session, section.mainCategory)) throw conflict('TAXONOMY_MAIN_HIDDEN');
}
export async function createSection(db: Db, raw: unknown, actor: string) {
  const input = parse(sectionCreateSchema, raw);
  return taxonomyTransaction(db, actor, async session => {
    // Imports resolve a category by its name, so section names stay unique across the shop.
    await assertNameFree(db, session, 'categories', input.name, {});
    const main = input.mainCategory ? await existing(db, session, mains, objectId(input.mainCategory)) : null;
    const position = await nextPosition(db, session, 'categories', main ? { mainCategory: main._id } : { mainCategory: { $exists: false } });
    const document = { _id: new ObjectId(), name: input.name, ...(input.nameAr ? { nameAr: input.nameAr } : {}), ...defaultCategoryArtwork,
      ...(main ? { mainCategory: main._id } : {}), ...(position === undefined ? {} : { position }),
      ...(main?.disabled === true ? { disabled: true, hiddenWithMain: true } : {}), createdAt: new Date() };
    await db.collection('categories').insertOne(document, { session });
    await recordMediaHistory(db, 'categories', { _id: document._id }, document, actor, 'Create; retain media reference', session);
    return { _id: document._id.toHexString() };
  });
}
export async function updateSection(db: Db, id: string, raw: unknown, actor: string) {
  const input = parse(sectionUpdateSchema, raw), _id = objectId(id);
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, 'categories', _id);
    if (input.name !== undefined && input.name !== previous.name) await assertNameFree(db, session, 'categories', input.name, {}, _id);
    const moving = input.mainCategory !== undefined && input.mainCategory !== String(previous.mainCategory ?? '');
    const main = moving && input.mainCategory ? await existing(db, session, mains, objectId(input.mainCategory)) : null;
    const { set, unset } = changes({ name: input.name, nameAr: input.nameAr, mainCategory: moving ? (main ? main._id : '') : undefined });
    if (moving) {
      // It joins the end of its new group.
      const position = await nextPosition(db, session, 'categories', main ? { mainCategory: main._id } : { mainCategory: { $exists: false } });
      if (position === undefined) unset.position = ''; else set.position = position;
      if (main?.disabled === true && previous.disabled !== true) Object.assign(set, { disabled: true, hiddenWithMain: true });
      if (main?.disabled !== true && previous.hiddenWithMain === true) { set.disabled = false; unset.hiddenWithMain = ''; }
    }
    if (!Object.keys(set).length && !Object.keys(unset).length) return { _id: id };
    await db.collection('categories').updateOne({ _id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { session });
    await audit(db, session, 'categories', _id, actor, 'Update section',
      { name: previous.name, nameAr: previous.nameAr, mainCategory: previous.mainCategory, disabled: previous.disabled }, { ...set, removed: Object.keys(unset) });
    return { _id: id };
  });
}

// ---------------------------------------------------------------- subcategories

const assigned = (db: Db, session: ClientSession, subcategory: ObjectId) =>
  db.collection('products').findOne({ $or: [{ subcategory }, { 'placements.subcategory': subcategory }], ...live }, { session, projection: { _id: 1 } });
export async function createSubcategory(db: Db, raw: unknown, actor: string) {
  const input = parse(subcategoryCreateSchema, raw);
  return taxonomyTransaction(db, actor, async session => {
    const section = await existing(db, session, 'categories', objectId(input.category));
    await assertNameFree(db, session, subs, input.name, { category: section._id });
    const position = await nextPosition(db, session, subs, { category: section._id });
    const document = { _id: new ObjectId(), category: section._id, name: input.name, ...(input.nameAr ? { nameAr: input.nameAr } : {}),
      ...(position === undefined ? {} : { position }), disabled: false, createdAt: new Date() };
    await db.collection(subs).insertOne(document, { session });
    await audit(db, session, subs, document._id, actor, 'Create subcategory', {}, { name: document.name, category: section._id });
    return { _id: document._id.toHexString() };
  });
}
export async function updateSubcategory(db: Db, id: string, raw: unknown, actor: string) {
  const input = parse(subcategoryUpdateSchema, raw), _id = objectId(id);
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, subs, _id);
    const moving = input.category !== undefined && input.category !== String(previous.category);
    const section = moving ? await existing(db, session, 'categories', objectId(input.category!)) : null;
    // Moving it with products inside would silently change which section those products belong to.
    if (moving && await assigned(db, session, _id)) throw conflict('TAXONOMY_NOT_EMPTY');
    const parent = section?._id ?? previous.category;
    if (input.name !== undefined || moving) await assertNameFree(db, session, subs, input.name ?? String(previous.name), { category: parent }, _id);
    const { set, unset } = changes({ name: input.name, nameAr: input.nameAr, disabled: input.hidden, category: section?._id });
    if (moving) {
      const position = await nextPosition(db, session, subs, { category: parent });
      if (position === undefined) unset.position = ''; else set.position = position;
    }
    if (!Object.keys(set).length && !Object.keys(unset).length) return { _id: id };
    await db.collection(subs).updateOne({ _id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { session });
    await audit(db, session, subs, _id, actor, 'Update subcategory',
      { name: previous.name, nameAr: previous.nameAr, category: previous.category, disabled: previous.disabled }, { ...set, removed: Object.keys(unset) });
    return { _id: id };
  });
}
export async function archiveSubcategory(db: Db, id: string, actor: string) {
  const _id = objectId(id);
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, subs, _id);
    if (await assigned(db, session, _id)) throw conflict('TAXONOMY_NOT_EMPTY');
    const fields = { archivedAt: new Date(), archivedBy: actor, disabled: true };
    await db.collection(subs).updateOne({ _id }, { $set: fields }, { session });
    await audit(db, session, subs, _id, actor, 'Archive subcategory', { name: previous.name, category: previous.category }, fields);
    return { _id: id };
  });
}

// ---------------------------------------------------------------- order, pictures and product placement

export async function orderTaxonomy(db: Db, raw: unknown, actor: string) {
  const input = parse(taxonomyOrderSchema, raw);
  return taxonomyTransaction(db, actor, async session => {
    const collection = input.level === 'main' ? mains : input.level === 'section' ? 'categories' : subs;
    let scope: Document = {};
    if (input.level === 'subcategory') scope = { category: objectId(input.parent) };
    if (input.level === 'section') {
      // "No main category" includes sections whose main category no longer exists.
      const known = (await db.collection(mains).find(live, { session, projection: { _id: 1 } }).toArray()).map(row => row._id);
      scope = input.parent ? { mainCategory: objectId(input.parent) } : { mainCategory: { $nin: known } };
    }
    const current = (await db.collection(collection).find({ ...scope, ...live }, { session, projection: { _id: 1 } }).toArray()).map(row => String(row._id));
    const wanted = new Set(input.ids);
    if (wanted.size !== input.ids.length || wanted.size !== current.length || current.some(id => !wanted.has(id))) throw conflict('TAXONOMY_CHANGED');
    await db.collection(collection).bulkWrite(input.ids.map((id, position) => ({ updateOne: { filter: { _id: new ObjectId(id) }, update: { $set: { position } } } })), { session });
    await audit(db, session, collection, new ObjectId(input.ids[0]), actor, 'Reorder', {}, { level: input.level, ids: input.ids });
    return { ordered: input.ids.length };
  });
}
const imageFields = { 'main-category-icon': [mains, 'iconImage'], 'main-category-banner': [mains, 'bannerImage'], subcategory: [subs, 'cloudinaryImages'] } as const;
export type TaxonomyArtworkKind = keyof typeof imageFields;
/** Records a picture the artwork upload has already verified with the storage provider. The previous address is audited. */
export function saveTaxonomyImage(db: Db, kind: TaxonomyArtworkKind, targetId: string, url: string, actor: string) {
  const [collection, field] = imageFields[kind], _id = objectId(targetId);
  if (!url.startsWith('https://res.cloudinary.com/') || url.length > 1000) throw new HttpError(400, 'INVALID_REQUEST');
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, collection, _id);
    const value = field === 'cloudinaryImages' ? [url] : url;
    if (JSON.stringify(previous[field]) === JSON.stringify(value)) return;
    await db.collection(collection).updateOne({ _id }, { $set: { [field]: value } }, { session });
    await audit(db, session, collection, _id, actor, 'Replace picture', { [field]: previous[field] }, { [field]: value });
  });
}
export function assertTaxonomyTarget(db: Db, kind: TaxonomyArtworkKind, targetId: string) {
  return db.collection(imageFields[kind][0]).findOne({ _id: objectId(targetId), ...live }, { ...options, projection: { _id: 1 } })
    .then(found => { if (!found) throw new HttpError(404, 'NOT_FOUND'); });
}
export async function removeTaxonomyImage(db: Db, raw: unknown, actor: string) {
  const input = parse(taxonomyImageRemoveSchema, raw), _id = objectId(input.id);
  const collection = input.level === 'main' ? mains : subs;
  const field = input.slot === 'icon' ? 'iconImage' : input.slot === 'banner' ? 'bannerImage' : 'cloudinaryImages';
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, collection, _id);
    if (previous[field] === undefined) return { _id: input.id };
    await db.collection(collection).updateOne({ _id }, { $unset: { [field]: '' } }, { session });
    await audit(db, session, collection, _id, actor, 'Remove picture', { [field]: previous[field] }, {});
    return { _id: input.id };
  });
}
/** A product's subcategory must belong to the product's own section. Both writers of a product use this check. */
export async function productSubcategory(db: Db, subcategory: string, category: ObjectId, session: ClientSession) {
  const found = await db.collection(subs).findOne({ _id: objectId(subcategory), category, ...live }, { session, projection: { _id: 1 } });
  if (!found) throw new HttpError(400, 'INVALID_REQUEST');
  return found._id;
}
/** Places many products of one section in a subcategory, or takes them out. Price, stock, section and visibility stay as
 *  they are. Repeating a request changes nothing. */
export async function assignSubcategory(db: Db, raw: unknown, actor: string): Promise<SubcategoryAssignResult> {
  const input = parse(subcategoryAssignSchema, raw), category = objectId(input.category);
  return taxonomyTransaction(db, actor, async session => {
    const target = input.subcategory ? await productSubcategory(db, input.subcategory, category, session) : null;
    const results: SubcategoryAssignResult['results'] = [];
    for (const id of input.ids) {
      const product = await db.collection('products').findOne({ _id: new ObjectId(id) }, { session, projection: { category: 1, subcategory: 1, archivedAt: 1 } });
      if (!product || product.archivedAt) { results.push({ id, ok: false, changed: false, reason: 'Product not found.' }); continue; }
      if (String(product.category) !== input.category) { results.push({ id, ok: false, changed: false, reason: 'This product is in another section. Open it to move it.' }); continue; }
      if (String(product.subcategory ?? '') === input.subcategory) { results.push({ id, ok: true, changed: false }); continue; }
      await db.collection('products').updateOne({ _id: product._id }, target ? { $set: { subcategory: target } } : { $unset: { subcategory: '' } }, { session });
      await audit(db, session, 'products', product._id, actor, 'Bulk subcategory placement', { subcategory: product.subcategory }, { subcategory: target });
      results.push({ id, ok: true, changed: true });
    }
    return { results };
  });
}

/** Checks a product's extra places and returns them ready to store. Each section must exist and not be archived, and each
 *  subcategory must belong to the section next to it. Places equal to the product's main place and repeats are dropped,
 *  so the same list can be sent again and again. A hidden section is allowed: staff may prepare a place before showing it. */
export async function productPlacements(db: Db, raw: ProductPlacement[], main: { category: ObjectId; subcategory?: ObjectId | undefined }, session: ClientSession) {
  const seen = new Set<string>(), places: { category: ObjectId; subcategory?: ObjectId }[] = [];
  for (const place of raw) {
    const category = objectId(place.category), sub = place.subcategory?.toLowerCase(), key = `${category}:${sub ?? ''}`;
    if (String(category) === String(main.category) && (!sub || String(main.subcategory ?? '') === sub)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!await db.collection('categories').findOne({ _id: category, ...live }, { session, projection: { _id: 1 } })) throw new HttpError(400, 'INVALID_REQUEST');
    places.push(sub ? { category, subcategory: await productSubcategory(db, sub, category, session) } : { category });
  }
  if (places.length > productPlacementLimit) throw new HttpError(400, 'INVALID_REQUEST');
  return places;
}
/** Lists many products in one more place, or takes them out of one. Only `placements` changes: the main section,
 *  subcategory, price, stock and visibility stay. Repeating a request changes nothing. */
export async function editPlacements(db: Db, raw: unknown, actor: string): Promise<SubcategoryAssignResult> {
  const input = parse(placementEditSchema, raw);
  return taxonomyTransaction(db, actor, async session => {
    const results: SubcategoryAssignResult['results'] = [];
    for (const id of input.ids) {
      const product = await db.collection('products').findOne({ _id: new ObjectId(id) }, { session, projection: { category: 1, subcategory: 1, placements: 1, archivedAt: 1 } });
      if (!product || product.archivedAt) { results.push({ id, ok: false, changed: false, reason: 'Product not found.' }); continue; }
      const current: Document[] = Array.isArray(product.placements) ? product.placements : [];
      const same = (item: Document) => String(item.category) === input.place.category && String(item.subcategory ?? '') === (input.place.subcategory ?? '');
      let next = current;
      if (input.action === 'remove') next = current.filter(item => !same(item));
      else {
        const added = await productPlacements(db, [input.place], { category: product.category, subcategory: product.subcategory }, session);
        // Already listed there, as the main place or as an extra: nothing to add.
        if (added.length && !current.some(same)) {
          if (current.length >= productPlacementLimit) { results.push({ id, ok: false, changed: false, reason: `A product can be listed in ${productPlacementLimit} extra places.` }); continue; }
          next = [...current, ...added];
        }
      }
      if (next.length === current.length) { results.push({ id, ok: true, changed: false }); continue; }
      await db.collection('products').updateOne({ _id: product._id }, next.length ? { $set: { placements: next } } : { $unset: { placements: '' } }, { session });
      await audit(db, session, 'products', product._id, actor, 'Bulk placement change', { placements: current }, { placements: next });
      results.push({ id, ok: true, changed: true });
    }
    return { results };
  });
}

// ---------------------------------------------------------------- search-page copy

const levelCollection = { main: mains, section: 'categories', subcategory: subs } as const;
/** Saves the search title, description, heading and page copy of one category page. The request carries the whole copy: a
 *  field left out or empty is removed, and the shop writes its own text in its place. Names, addresses and visibility
 *  are not touched. The earlier copy is kept in the audit record. */
export async function updateTaxonomySeo(db: Db, raw: unknown, actor: string) {
  const input = parse(taxonomySeoUpdateSchema, raw), _id = objectId(input.id), collection = levelCollection[input.level];
  const seo = Object.fromEntries(Object.entries(input.seo).filter(([, value]) => typeof value === 'string' && value.trim() !== ''));
  return taxonomyTransaction(db, actor, async session => {
    const previous = await existing(db, session, collection, _id);
    if (JSON.stringify(previous.seo ?? {}) === JSON.stringify(seo)) return { _id: input.id, changed: false };
    // `updatedAt` is what the category sitemap reports as the page's last change.
    await db.collection(collection).updateOne({ _id }, Object.keys(seo).length ? { $set: { seo, updatedAt: new Date() } } : { $set: { updatedAt: new Date() }, $unset: { seo: '' } }, { session });
    await audit(db, session, collection, _id, actor, 'Update search page copy', { seo: previous.seo ?? null }, { seo: Object.keys(seo).length ? seo : null });
    return { _id: input.id, changed: true };
  });
}

// ---------------------------------------------------------------- moving products between places

const moveReason = 'Bulk move';
/** Moves products to one section (and optionally one of its subcategories) from wherever they are now. Price, stock and
 *  visibility never change. A move to another section changes which coupons and wholesale rules reach the product, so the
 *  result counts those. Repeating a request changes nothing; a preview (`dryRun`) writes nothing. Every change carries
 *  one batch id, which `undoProductMove` reverses. */
export async function moveProducts(db: Db, raw: unknown, actor: string): Promise<ProductMoveResult> {
  const input = parse(productMoveSchema, raw), category = objectId(input.category);
  return taxonomyTransaction(db, actor, async session => {
    await existing(db, session, 'categories', category);
    const target = input.subcategory ? await productSubcategory(db, input.subcategory, category, session) : null;
    const batch = new ObjectId();
    const results: ProductMoveResult['results'] = [];
    let sectionChanges = 0;
    for (const id of input.ids) {
      const product = await db.collection('products').findOne({ _id: new ObjectId(id) }, { session, projection: { category: 1, subcategory: 1, archivedAt: 1 } });
      if (!product || product.archivedAt) { results.push({ id, ok: false, changed: false, reason: 'Product not found.' }); continue; }
      const sameSection = String(product.category) === input.category;
      if (sameSection && String(product.subcategory ?? '') === input.subcategory) { results.push({ id, ok: true, changed: false }); continue; }
      if (!sameSection) sectionChanges += 1;
      if (!input.dryRun) {
        await db.collection('products').updateOne({ _id: product._id }, target ? { $set: { category, subcategory: target } } : { $set: { category }, $unset: { subcategory: '' } }, { session });
        await db.collection('catalog_audit').insertOne({ entityId: product._id, collection: 'products', actor, reason: moveReason, batch,
          before: { category: product.category, subcategory: product.subcategory ?? null }, after: { category, subcategory: target }, createdAt: new Date() }, { session });
      }
      results.push({ id, ok: true, changed: true });
    }
    const changed = results.filter(item => item.changed).length;
    return { batch: changed && !input.dryRun ? batch.toHexString() : '', dryRun: input.dryRun, changed, sectionChanges, results };
  });
}
/** Reverses one move batch. A product is restored only if it still sits where the batch put it, so a later edit by staff
 *  is never overwritten, and repeating the undo changes nothing. */
export async function undoProductMove(db: Db, raw: unknown, actor: string): Promise<ProductMoveResult> {
  const input = parse(productMoveUndoSchema, raw), batch = objectId(input.batch);
  return taxonomyTransaction(db, actor, async session => {
    const rows = await db.collection('catalog_audit').find({ batch, reason: moveReason, collection: 'products' }, { session }).limit(500).toArray();
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND');
    const undo = new ObjectId(), results: ProductMoveResult['results'] = [];
    let sectionChanges = 0;
    for (const row of rows) {
      const id = String(row.entityId), product = await db.collection('products').findOne({ _id: row.entityId }, { session, projection: { category: 1, subcategory: 1 } });
      const here = product && String(product.category) === String(row.after.category) && String(product.subcategory ?? '') === String(row.after.subcategory ?? '');
      if (!product || !here) { results.push({ id, ok: Boolean(product), changed: false, reason: product ? 'Changed since the move, left as it is.' : 'Product not found.' }); continue; }
      if (String(row.before.category) !== String(row.after.category)) sectionChanges += 1;
      await db.collection('products').updateOne({ _id: product._id }, row.before.subcategory
        ? { $set: { category: row.before.category, subcategory: row.before.subcategory } } : { $set: { category: row.before.category }, $unset: { subcategory: '' } }, { session });
      await db.collection('catalog_audit').insertOne({ entityId: product._id, collection: 'products', actor, reason: 'Undo bulk move', batch: undo, undoes: batch,
        before: row.after, after: row.before, createdAt: new Date() }, { session });
      results.push({ id, ok: true, changed: true });
    }
    return { batch: results.some(item => item.changed) ? undo.toHexString() : '', dryRun: false, changed: results.filter(item => item.changed).length, sectionChanges, results };
  });
}
