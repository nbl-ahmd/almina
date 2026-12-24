import { ObjectId, type Db, type Document } from 'mongodb';
import { activityProductsQuerySchema, activityProductsSchema, addDays, uaeDayStart, type ActivityProducts } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { queryOptions } from '../../database.js';

/** Who added products and who put them live, read from the records written in the same transaction as the change itself:
 *  the opening stock entry names who created a product, and `catalog_audit` holds every publish and hide with the state
 *  before and after. They are complete where the activity log is not, and reach further back than it does. */
type Step = { at: Date; actor: string | null };
export type ProductWork = { id: string; code: string | null; name: string | null; imported: boolean; state: 'live' | 'hidden' | 'removed';
  /** Created one by one by a person; null for imports and products without an opening stock entry. */
  added: Step | null;
  /** The first time the product was ever on sale. Saving a draft, hiding and showing again never create a second one. */
  live: Step | null;
  /** Later times it was put back on sale. */
  again: Step[] };

/** A new product is on sale from the moment it is saved; "save as draft" hides it right after its photos are uploaded. */
const draftWindow = 15 * 60000;
const openingStock = 'Initial catalog stock';
const shown = (state: Document) => state.disabled !== true && state.published !== false;
const personId = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value) ? value.toLowerCase() : value instanceof ObjectId ? String(value) : null;
type Event = Step & { from: boolean; to: boolean };

export function productWork(product: Document, creation: Step | null, events: Event[]): ProductWork {
  const imported = product.importedFirst === true;
  const steps = [...events].sort((a, b) => Number(a.at) - Number(b.at)), first = steps[0];
  const state = product.archivedAt ? 'removed' as const : shown(product) ? 'live' as const : 'hidden' as const;
  // Without a publish or hide on record, a product still has the state it was created with. Removing one hides it without such a record.
  const startedLive = !imported && (first ? first.from : state === 'live' || (state === 'removed' && product.catalogManaged !== true && creation !== null));
  const draft = startedLive && creation !== null && first !== undefined && !first.to && Number(first.at) - Number(creation.at) <= draftWindow;
  let live: Step | null = null, ever = false;
  const again: Step[] = [];
  if (startedLive && !draft) { ever = true; live = creation; }
  for (const [index, event] of steps.entries()) {
    // On sale before this step without a record of how: it was live earlier, and nobody can be credited.
    if (event.from && !ever && !(draft && index === 0)) ever = true;
    if (event.from || !event.to) continue;
    const step = { at: event.at, actor: event.actor };
    if (ever) again.push(step); else { ever = true; live = step; }
  }
  return { id: String(product._id), code: typeof product.product_id === 'string' ? product.product_id.slice(0, 40) : null, name: typeof product.name === 'string' ? product.name.slice(0, 200) : null,
    imported, state, added: imported ? null : creation, live, again };
}

/** Every product created or published within the days, with its whole publishing history. */
export async function readProductWork(db: Db, period: { from: string; to: string }): Promise<{ products: ProductWork[]; within: (step: Step | null) => step is Step }> {
  const start = uaeDayStart(period.from), end = uaeDayStart(addDays(period.to, 1));
  const within = (step: Step | null): step is Step => step !== null && step.at >= start && step.at < end;
  // Identifiers carry their creation time, so the primary index bounds both reads. An hour either side allows for clock differences.
  const bounds = { $gte: ObjectId.createFromTime(Number(start) / 1000 - 3600), $lt: ObjectId.createFromTime(Number(end) / 1000 + 3600) };
  const [created, published] = await Promise.all([
    db.collection('products').find({ _id: bounds }, { ...queryOptions, projection: { _id: 1 } }).toArray(),
    db.collection('catalog_audit').find({ _id: bounds, collection: 'products', 'after.published': true }, { ...queryOptions, projection: { entityId: 1 } }).toArray(),
  ]);
  const ids = [...new Map([...created.map(row => row._id), ...published.map(row => row.entityId)].filter(id => id instanceof ObjectId).map(id => [String(id), id])).values()];
  if (!ids.length) return { products: [], within };
  const [products, creations, audit, imports] = await Promise.all([
    db.collection('products').find({ _id: { $in: ids } }, { ...queryOptions, projection: { product_id: 1, name: 1, disabled: 1, published: 1, archivedAt: 1, catalogManaged: 1 } }).toArray(),
    db.collection('inventory_adjustments').find({ productId: { $in: ids }, reason: openingStock }, { ...queryOptions, projection: { productId: 1, actor: 1, createdAt: 1 } }).toArray(),
    db.collection('catalog_audit').find({ entityId: { $in: ids }, collection: 'products', 'after.published': { $type: 'bool' } }, { ...queryOptions, projection: { entityId: 1, actor: 1, createdAt: 1, 'before.disabled': 1, 'before.published': 1, 'after.disabled': 1, 'after.published': 1 } }).toArray(),
    // An import creates hidden products, and hides a product it updates. Neither leaves a publish or hide record.
    db.collection('catalog_import_changes').find({ productId: { $in: ids } }, { ...queryOptions, projection: { productId: 1, actor: 1, createdAt: 1, 'previous._id': 1, 'previous.disabled': 1, 'previous.published': 1 } }).toArray(),
  ]);
  const creation = new Map(creations.map(row => [String(row.productId), { at: row.createdAt as Date, actor: personId(row.actor) }]));
  const events = new Map<string, Event[]>(), importedFirst = new Set<string>();
  const add = (id: unknown, event: Event) => { const key = String(id); events.set(key, [...events.get(key) ?? [], event]); };
  for (const row of audit) { const before = row.before ?? {}; add(row.entityId, { at: row.createdAt, actor: personId(row.actor), from: shown(before), to: shown({ ...before, ...row.after }) }); }
  for (const row of imports) { if (!row.previous) importedFirst.add(String(row.productId)); else add(row.productId, { at: row.createdAt, actor: personId(row.actor), from: shown(row.previous), to: false }); }
  return { within, products: products.map(product => productWork({ ...product, importedFirst: importedFirst.has(String(product._id)) }, creation.get(String(product._id)) ?? null, events.get(String(product._id)) ?? [])) };
}

/** The products behind the counts, newest first, so each one that is paid for can be checked. */
export async function readActivityProducts(db: Db, raw: unknown): Promise<ActivityProducts> {
  const parsed = activityProductsQuerySchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const query = parsed.data, { products, within } = await readProductWork(db, query);
  const by = (step: Step | null) => within(step) && (!query.actor || step.actor === query.actor);
  const wentLive = products.filter(product => by(product.live)), waiting = products.filter(product => by(product.added) && product.state === 'hidden' && !product.live);
  const chosen = (query.show === 'live' ? wentLive : waiting)
    .map(product => ({ product, at: (query.show === 'live' ? product.live : product.added)!.at })).sort((a, b) => Number(b.at) - Number(a.at) || a.product.id.localeCompare(b.product.id));
  const page = chosen.slice(0, Number(query.limit)).map(item => item.product);
  const people = [...new Set(page.flatMap(product => [product.added?.actor, product.live?.actor]).filter(id => typeof id === 'string'))];
  const users = await db.collection('users').find({ _id: { $in: people.map(id => new ObjectId(id)) } }, { ...queryOptions, projection: { name: 1, username: 1 } }).toArray();
  const names = new Map(users.map(user => [String(user._id), String(user.name ?? user.username ?? '').slice(0, 100)]));
  const step = (value: Step | null) => value ? { at: value.at.toISOString(), by: value.actor ? names.get(value.actor) ?? null : null } : null;
  return activityProductsSchema.parse({ total: chosen.length, live: wentLive.length, waiting: waiting.length,
    items: page.map(product => ({ id: product.id, code: product.code, name: product.name, imported: product.imported, state: product.state, added: step(product.added), live: step(product.live) })) });
}
