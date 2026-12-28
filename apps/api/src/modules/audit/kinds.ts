import type { Document } from 'mongodb';
import type { ActivityKind, activityAreas } from '@almina/contracts';

export type Area = (typeof activityAreas)[number];
type Work = 'added' | 'edited' | 'photos' | 'visibility' | 'removed' | 'imported' | 'other';
/** What each product request is, by method and stored route. Counts come from this table, never from the stored action text or
 *  area: those filed upload preparation and import previews as work, and artwork for banners under products. */
const productWork: Record<string, { work: Work; bulk?: true }> = {
  'POST /products': { work: 'added' }, 'PUT /products/:id': { work: 'edited' }, 'DELETE /products/:id': { work: 'removed' },
  'POST /media/products/:id': { work: 'photos' }, 'POST /media/products/:id/commit': { work: 'photos' },
  'PUT /products/publish/:id': { work: 'visibility' }, 'PUT /products/live/:id': { work: 'visibility' }, 'POST /products/visibility': { work: 'visibility', bulk: true },
  'POST /products/pharmacy/availability': { work: 'visibility' },
  'POST /products/type': { work: 'edited', bulk: true }, 'POST /products/enrichment/apply': { work: 'edited', bulk: true },
  'POST /products/gtin-from-barcode': { work: 'edited', bulk: true }, 'POST /taxonomy/products': { work: 'edited', bulk: true },
  'POST /taxonomy/placements': { work: 'edited', bulk: true }, 'POST /taxonomy/move': { work: 'edited', bulk: true }, 'POST /taxonomy/move/undo': { work: 'edited', bulk: true },
  'POST /batch': { work: 'imported', bulk: true }, 'POST /catalog-import/commit': { work: 'imported', bulk: true }, 'POST /recovery/commit': { work: 'imported', bulk: true },
  'POST /catalog-import/rollback': { work: 'other' },
};
/** Requests that prepare or look something up and change nothing. */
const preparation = new Set(['POST /media/products/:id/sign', 'POST /media/artwork/sign', 'POST /catalog-import/preview', 'POST /catalog-import/report',
  'POST /recovery/preview', 'POST /products/enrichment/preview', 'POST /auth/delivery-place-search', 'POST /auth/order-routing/preview', 'POST /orders/quote',
  'POST /checkout/quote', 'POST /checkout/location', 'POST /checkout/coverage', 'POST /growth/coupon-preview', 'POST /search/query', 'POST /search/events']);
const signIn = new Set(['POST /auth/login', 'POST /auth/logout']);
const artworkRoute = '/media/artwork/commit';
const taxonomyProductRoutes = Object.keys(productWork).filter(key => key.includes(' /taxonomy/')).map(key => key.split(' ')[1]!);

export const workKey = (method: string, route: string) => `${method} ${route}`;
export const productWorkOf = (key: string) => productWork[key];
export const isPreparation = (key: string) => preparation.has(key);
export const isSignIn = (key: string) => signIn.has(key);

export type ArtworkArea = 'banners' | 'categories' | 'whatsapp' | 'marketing';
export function artworkArea(kind: unknown): ArtworkArea | null {
  return kind === 'banner' ? 'banners' : kind === 'poster' ? 'whatsapp' : kind === 'marketing' ? 'marketing'
    : typeof kind === 'string' && ['category', 'main-category-icon', 'main-category-banner', 'subcategory'].includes(kind) ? 'categories' : null;
}
/** The artwork area as a database expression. Older records did not keep the kind, but the accepted requests differ in their
 *  field names: only a banner has a link, only category pictures name a record. A poster and a marketing picture look alike. */
const has = (field: string) => ({ $in: [field, { $ifNull: ['$fields', []] }] });
const artworkExpression = { $switch: { branches: [
  { case: { $ne: ['$route', artworkRoute] }, then: null }, { case: { $gt: ['$artwork', null] }, then: '$artwork' },
  { case: has('link'), then: 'banners' }, { case: { $or: ['categoryId', 'targetId', 'name', 'color'].map(has) }, then: 'categories' },
], default: 'unknown' } };
/** The area a record belongs to, corrected for the two groups that used to be filed elsewhere. */
export const areaExpression = { $let: { vars: { art: artworkExpression }, in: { $switch: { branches: [
  { case: { $eq: ['$$art', 'unknown'] }, then: 'other' }, { case: { $ne: ['$$art', null] }, then: '$$art' },
  { case: { $in: ['$route', taxonomyProductRoutes] }, then: 'products' },
], default: '$area' } } } };
export const keyExpression = { $concat: ['$method', ' ', '$route'] };
const keysOf = (work: Work, bulk?: boolean) => Object.entries(productWork).filter(([, value]) => value.work === work && (bulk === undefined || Boolean(value.bulk) === bulk)).map(([key]) => key);
export const productKeys = { added: keysOf('added'), edited: keysOf('edited'), photos: keysOf('photos'), visibility: keysOf('visibility'), removed: keysOf('removed') };
const pair = (key: string) => { const [method, route] = key.split(' '); return { method, route }; };
/** Preparation that went through says nothing about work done; a refused attempt is always shown. */
export const withoutPreparation: Document = { $nor: [{ outcome: 'done', $or: [{ dryRun: true }, ...[...preparation].map(pair)] }] };
export function kindMatch(kind: ActivityKind): Document {
  if (kind === 'refused') return { outcome: 'refused' };
  if (kind === 'orders') return { outcome: 'done', area: 'orders', targetId: { $type: 'string' } };
  return { outcome: 'done', $or: keysOf(kind).map(pair) };
}

/** Corrects the wording of older records; newer ones are written with it. */
export function actionText(stored: string, key: string, area: Area): string {
  if (key === `POST ${artworkRoute}`) return area === 'banners' ? 'Published a banner' : area === 'categories' ? 'Changed a category picture'
    : area === 'whatsapp' ? 'Uploaded a WhatsApp poster' : area === 'marketing' ? 'Uploaded a marketing picture' : 'Uploaded artwork (type not recorded)';
  return exactLabels[key] ?? stored;
}
export const exactLabels: Record<string, string> = {
  'POST /batch': 'Imported products from a file', 'POST /catalog-import/commit': 'Imported products', 'POST /recovery/commit': 'Imported recovered products',
  'POST /catalog-import/rollback': 'Undid a product import', 'POST /catalog-import/preview': 'Checked an import file', 'POST /recovery/preview': 'Checked an import file',
  'POST /catalog-import/report': 'Read an import report', 'POST /products/enrichment/preview': 'Checked a details file',
  'POST /products/pharmacy/availability': 'Turned a product on or off', 'PUT /products/live/:id': 'Published or hid a product',
  'POST /products/visibility': 'Showed or hid several products', 'POST /products/type': 'Set the type of several products',
  'POST /products/enrichment/apply': 'Updated product details from a file', 'POST /products/gtin-from-barcode': 'Used barcodes as GTIN for several products',
  'POST /taxonomy/products': 'Set the subcategory of several products', 'POST /taxonomy/placements': 'Changed where several products are listed',
  'POST /taxonomy/move': 'Moved several products to a category', 'POST /taxonomy/move/undo': 'Undid a product move',
  'POST /media/products/:id/sign': 'Prepared a photo upload', 'POST /media/artwork/sign': 'Prepared an artwork upload',
  'POST /orders/:id/status': 'Updated an order', 'PUT /orders/decline-cancel/:id': 'Kept an order after a cancel request',
  'POST /auth/password': 'Changed their own password', 'PUT /auth/users/:id/password': 'Reset a staff password',
  'POST /growth/coupons': 'Saved a coupon', 'POST /growth/coupon-delete': 'Deleted a coupon', 'POST /growth/home-layout': 'Changed the home page layout',
};

const ids = (value: unknown): string[] => [...new Set((Array.isArray(value) ? value : []).map(item => String(item).toLowerCase()).filter(item => /^[a-f0-9]{24}$/.test(item)))].slice(0, 500);
const whole = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
type Fields = Record<string, unknown>;
const object = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
export const pharmacySwitch = 'POST /products/pharmacy/availability', liveSwitch = 'PUT /products/live/:id';
/** Whether the answer of this request says which products it changed, so it is worth reading. */
export const reportsResult = (key: string) => key === 'POST /products' || key === pharmacySwitch || key === liveSwitch || productWork[key]?.bulk === true;
/** Which products a request really changed, taken from its answer: identifiers and counts only, nothing else is kept. */
export function resultOf(key: string, body: unknown, answer: unknown): { targetId?: string; targetIds?: string[]; items?: number; dryRun?: true; live?: boolean; unchanged?: true } {
  const reply = object(answer), input = object(body);
  if (key === 'POST /products') { const [created] = ids([object(reply.product)._id]); return created ? { targetId: created } : {}; }
  // A switch that was already in the chosen position is not work, and is not recorded.
  if ((key === pharmacySwitch || key === liveSwitch) && reply.changed === false) return { unchanged: true };
  if (key === liveSwitch) return typeof reply.live === 'boolean' ? { live: reply.live } : {};
  if (key === pharmacySwitch) { const [id] = ids([reply.id]); return id && reply.changed === true && typeof reply.available === 'boolean' ? { targetId: id, live: reply.available } : {}; }
  if (key === 'POST /batch') return { items: whole(reply.count) };
  if (key === 'POST /recovery/commit') return { items: reply.replayed === true ? 0 : whole(reply.created) };
  // `processed` is a running total across the steps of one import, so each step reports its own rows.
  if (key === 'POST /catalog-import/commit') return { items: whole(reply.created) + whole(reply.updated) };
  if (key === 'POST /products/enrichment/apply') {
    const left = new Map<string, number>();
    for (const change of Array.isArray(input.changes) ? input.changes : []) { const id = String(object(change).id).toLowerCase(); left.set(id, (left.get(id) ?? 0) + 1); }
    for (const skip of Array.isArray(reply.skipped) ? reply.skipped : []) { const id = String(object(skip).id).toLowerCase(); left.set(id, (left.get(id) ?? 0) - 1); }
    return { targetIds: ids([...left].filter(([, count]) => count > 0).map(([id]) => id)) };
  }
  if (reply.dryRun === true) return { dryRun: true };
  if (!Array.isArray(reply.results)) return {};
  return { targetIds: ids(reply.results.filter(item => object(item).changed === true).map(item => object(item).id)),
    ...(key === 'POST /products/visibility' && typeof input.live === 'boolean' ? { live: input.live } : {}) };
}
