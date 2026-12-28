import { ObjectId, type Db, type Document } from 'mongodb';
import { activityCountsSchema, activityEntriesQuerySchema, activityEntriesSchema, activitySummaryQuerySchema, activitySummarySchema, addDays, uaeDay, uaeDayStart,
  type ActivityCounts, type ActivityEntries, type ActivityEntry, type ActivitySummary } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { queryOptions } from '../../database.js';
import { isWaiting, readProductWork } from './live.js';
import { liveSwitch, actionText, areaExpression, isPreparation, isSignIn, keyExpression, kindMatch, pharmacySwitch, productKeys, productWorkOf, withoutPreparation, workKey, type Area } from './kinds.js';

const timezone = 'Asia/Dubai';
const empty = (): ActivityCounts => activityCountsSchema.parse({});
type Period = { from: string; to: string; actor?: string | undefined };
/** Whole UAE days, both included. Served by the {at} and {actorId, at} indexes. */
const periodMatch = (query: Period): Document => ({ at: { $gte: uaeDayStart(query.from), $lt: uaeDayStart(addDays(query.to, 1)) }, ...(query.actor ? { actorId: new ObjectId(query.actor) } : {}) });
const areaStages = (area?: Area): Document[] => [{ $set: { area: areaExpression } }, ...(area ? [{ $match: { area } }] : [])];

type Tally = { _id: { day: string; actor: ObjectId; key: string; area: Area; outcome: string; dryRun: boolean; linked: boolean; counted: boolean };
  n: number; items: number; firstAt: Date; lastAt: Date; who: { at: Date; name: string; store: boolean } };
function tally(counts: ActivityCounts, row: Tally) {
  const { key, area, outcome, linked, counted } = row._id, n = row.n;
  if (outcome === 'refused') { counts.refused += n; return; }
  if (isPreparation(key) || row._id.dryRun) return;
  if (isSignIn(key)) { counts.signIns += n; return; }
  counts.changes += n;
  const product = productWorkOf(key);
  if (!product) { if (area === 'orders') counts.orderSteps += n; else if (area === 'products') counts.other += n; else counts[area] += n; return; }
  if (product.work === 'other') { counts.other += n; return; }
  counts.productSaves += n;
  if (product.work === 'added') { counts.added += n; if (!linked) counts.unlinkedAdds += n; }
  if (product.work === 'edited') counts.editSaves += n;
  if (product.work === 'imported') counts.imported += row.items;
  if (product.bulk && !counted) counts.uncountedBulk += n;
}
/** How many different records each group touched. A record is reduced to one row per level first, so repeats never add up. */
const distinct = (level: 'all' | 'actor' | 'day' | 'both'): Document[] => {
  const key = { ...(level === 'actor' || level === 'both' ? { actor: '$actor' } : {}), ...(level === 'day' || level === 'both' ? { day: '$day' } : {}) };
  const again = Object.fromEntries(Object.keys(key).map(name => [name, `$_id.${name}`]));
  return [{ $group: { _id: { ...key, set: '$sets', target: '$targets' } } }, { $group: { _id: { ...again, set: '$_id.set' }, n: { $sum: 1 } } }];
};
type Distinct = { _id: { actor?: ObjectId; day?: string; set: 'products' | 'edited' | 'photos' | 'visibility' | 'removed' | 'orders' }; n: number };

/** Totals, people and days for whole UAE calendar days, counted by the database over every record of the period. */
export async function readActivitySummary(db: Db, raw: unknown): Promise<ActivitySummary> {
  const parsed = activitySummaryQuerySchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const query = parsed.data, log = db.collection('staff_activity');
  const day = { $dateToString: { date: '$at', format: '%Y-%m-%d', timezone } };
  const branch = (keys: string[], set: string) => ({ case: { $in: ['$key', keys] }, then: [set, 'products'] });
  const productArea = !query.area || query.area === 'products';
  const [rows, sets, first, accounts, work] = await Promise.all([
    log.aggregate<Tally>([{ $match: periodMatch(query) }, ...areaStages(query.area),
      { $group: { _id: { day, actor: '$actorId', key: keyExpression, area: '$area', outcome: '$outcome', dryRun: { $eq: ['$dryRun', true] },
        linked: { $eq: [{ $type: '$targetId' }, 'string'] }, counted: { $or: [{ $isArray: '$targetIds' }, { $isNumber: '$items' }] } },
      n: { $sum: 1 }, items: { $sum: '$items' }, firstAt: { $min: '$at' }, lastAt: { $max: '$at' }, who: { $max: { at: '$at', name: '$actorName', store: '$storeAccount' } } } }], queryOptions).toArray(),
    log.aggregate<{ all: Distinct[]; actor: Distinct[]; day: Distinct[]; both: Distinct[] }>([{ $match: { ...periodMatch(query), outcome: 'done', dryRun: { $ne: true } } }, ...areaStages(query.area),
      { $project: { _id: 0, actor: '$actorId', day, area: 1, key: keyExpression, targets: { $ifNull: ['$targetIds', { $cond: [{ $eq: [{ $type: '$targetId' }, 'string'] }, ['$targetId'], []] }] } } },
      { $set: { sets: { $switch: { branches: [branch(productKeys.added, 'products'), branch(productKeys.edited, 'edited'), branch(productKeys.photos, 'photos'),
        branch(productKeys.visibility, 'visibility'), branch(productKeys.removed, 'removed'), { case: { $eq: ['$area', 'orders'] }, then: ['orders'] }], default: [] } } } },
      { $unwind: '$targets' }, { $unwind: '$sets' }, { $group: { _id: { actor: '$actor', day: '$day', sets: '$sets', targets: '$targets' } } }, { $replaceRoot: { newRoot: '$_id' } },
      { $facet: { all: distinct('all'), actor: distinct('actor'), day: distinct('day'), both: distinct('both') } }], queryOptions).toArray(),
    log.find({}, { ...queryOptions, projection: { at: 1 } }).sort({ at: 1 }).limit(1).toArray(),
    db.collection('users').find({ disabled: { $ne: true }, role: { $in: ['admin', 'user'] } }, { ...queryOptions, projection: { name: 1, username: 1, accountType: 1 } }).limit(200).toArray(),
    // Without it the page still works: made live is then absent, never zero, and added comes from the log.
    productArea ? readProductWork(db, query).catch(() => null) : null,
  ]);
  type Worked = { id: string; name: string; storeAccount: boolean; counts: ActivityCounts; firstAt: Date; lastAt: Date; named: Date };
  const totals = empty(), people = new Map<string, Worked & { days: Set<string> }>(), days = new Map<string, { counts: ActivityCounts; people: Map<string, Worked> }>();
  for (let at = query.from; at <= query.to; at = addDays(at, 1)) days.set(at, { counts: empty(), people: new Map() });
  type Seen = Pick<Tally, 'firstAt' | 'lastAt' | 'who'> & { _id: { actor: ObjectId } };
  const join = <T extends Worked>(map: Map<string, T>, row: Seen, extra: Omit<T, keyof Worked>) => {
    const id = String(row._id.actor), found = map.get(id) ?? { id, name: '', storeAccount: false, counts: empty(), firstAt: row.firstAt, lastAt: row.lastAt, named: new Date(0), ...extra } as T;
    if (row.firstAt < found.firstAt) found.firstAt = row.firstAt;
    if (row.lastAt > found.lastAt) found.lastAt = row.lastAt;
    // The name used most recently: a renamed account stays one person.
    if (row.who.at >= found.named) { found.named = row.who.at; found.name = String(row.who.name ?? '').slice(0, 100); found.storeAccount = row.who.store === true; }
    map.set(id, found); return found;
  };
  for (const row of rows) {
    const onDay = days.get(row._id.day)!, person = join(people, row, { days: new Set<string>() }), personDay = join(onDay.people, row, {});
    for (const counts of [totals, onDay.counts, person.counts, personDay.counts]) tally(counts, row);
    if (personDay.counts.changes) person.days.add(row._id.day);
  }
  const found = sets[0];
  for (const row of found?.all ?? []) totals[row._id.set] = row.n;
  for (const row of found?.actor ?? []) people.get(String(row._id.actor))!.counts[row._id.set] = row.n;
  for (const row of found?.day ?? []) days.get(row._id.day!)!.counts[row._id.set] = row.n;
  for (const row of found?.both ?? []) days.get(row._id.day!)!.people.get(String(row._id.actor))!.counts[row._id.set] = row.n;
  // Added and made live come from the product records, not the log: see live.ts.
  if (work) await countProducts(work);
  async function countProducts({ products, within }: NonNullable<typeof work>) {
    type Step = NonNullable<(typeof products)[number]['live']>;
    const everyCount = () => [totals, ...[...people.values()].map(row => row.counts), ...[...days.values()].flatMap(day => [day.counts, ...[...day.people.values()].map(row => row.counts)])];
    for (const counts of everyCount()) counts.added = 0;
    const unknown = { live: 0, added: 0 };
    const steps: { step: Step; count: (counts: ActivityCounts) => void }[] = [];
    const include = (step: Step | null, count: (counts: ActivityCounts) => void) => { if (within(step) && step.actor && (!query.actor || step.actor === query.actor)) steps.push({ step, count }); };
    for (const product of products) {
      if (within(product.live) && !product.live.actor) unknown.live++;
      if (within(product.added) && !product.added.actor) unknown.added++;
      include(product.added, counts => { counts.added++; if (isWaiting(product)) counts.waiting = (counts.waiting ?? 0) + 1; });
      include(product.live, counts => { counts.live = (counts.live ?? 0) + 1; if (product.state === 'live') counts.liveNow = (counts.liveNow ?? 0) + 1; if (product.imported) counts.liveImported = (counts.liveImported ?? 0) + 1; });
      // One product counts once per person and day however often it was hidden and shown.
      const seen = new Set<string>();
      for (const step of product.again) { const key = `${step.actor} ${uaeDay(step.at)}`; if (!seen.has(key)) { seen.add(key); include(step, counts => { counts.liveAgain = (counts.liveAgain ?? 0) + 1; }); } }
    }
    const unnamed = [...new Set(steps.map(({ step }) => step.actor!))].filter(id => !people.has(id));
    const users = unnamed.length ? await db.collection('users').find({ _id: { $in: unnamed.map(id => new ObjectId(id)) } }, { ...queryOptions, projection: { name: 1, username: 1, accountType: 1 } }).toArray() : [];
    const known = new Map(users.map(user => [String(user._id), { name: String(user.name ?? user.username ?? ''), store: user.accountType === 'branch' }]));
    for (const { step, count } of steps) {
      const id = step.actor!, date = uaeDay(step.at), onDay = days.get(date)!, named = people.get(id), who = named ? { name: named.name, store: named.storeAccount } : known.get(id) ?? { name: 'Former account', store: false };
      const seen: Seen = { _id: { actor: new ObjectId(id) }, firstAt: step.at, lastAt: step.at, who: { at: new Date(0), ...who } };
      const person = join(people, seen, { days: new Set<string>() }), personDay = join(onDay.people, seen, {});
      for (const counts of [totals, onDay.counts, person.counts, personDay.counts]) count(counts);
      person.days.add(date);
    }
    if (!query.actor) { totals.liveUnknown = unknown.live; totals.addedUnknown = unknown.added; }
    for (const counts of everyCount())
      for (const key of ['live', 'liveNow', 'liveImported', 'liveAgain', 'waiting'] as const) counts[key] ??= 0;
  }
  const busiest = <T extends Worked>(map: Map<string, T>) => [...map.values()].sort((a, b) => (b.counts.live ?? 0) - (a.counts.live ?? 0) || b.counts.added - a.counts.added || b.counts.changes - a.counts.changes || a.name.localeCompare(b.name)).slice(0, 200);
  const shown = (person: Worked) => ({ id: person.id, name: person.name, storeAccount: person.storeAccount, counts: person.counts, firstAt: person.firstAt.toISOString(), lastAt: person.lastAt.toISOString() });
  const staff = new Map(accounts.map(user => [String(user._id), { id: String(user._id), name: String(user.name ?? user.username ?? '').slice(0, 100), storeAccount: user.accountType === 'branch' }]));
  for (const person of busiest(people)) if (!staff.has(person.id)) staff.set(person.id, { id: person.id, name: person.name, storeAccount: person.storeAccount });
  return activitySummarySchema.parse({ from: query.from, to: query.to, recordedSince: first[0]?.at?.toISOString() ?? null, totals,
    people: busiest(people).map(person => ({ ...shown(person), activeDays: person.days.size })),
    days: [...days].map(([date, value]) => ({ day: date, counts: value.counts, people: busiest(value.people).map(shown) })),
    staff: [...staff.values()].sort((a, b) => a.name.localeCompare(b.name)) });
}

type Target = ActivityEntry['targets'][number];
/** Names for the records on one page. Orders give their number only: no customer detail is read. */
async function resolveNames(db: Db, docs: Document[]) {
  const wanted = { products: new Set<string>(), orders: new Set<string>(), categories: new Set<string>(), banners: new Set<string>(), users: new Set<string>() };
  const valid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
  for (const doc of docs) {
    const group = groupOf(doc);
    if (group) for (const id of targetsOf(doc)) wanted[group].add(id);
    for (const change of doc.changes ?? []) if (change.field === 'category') for (const id of [change.from, change.to]) if (valid(id)) wanted.categories.add(id);
  }
  const names = new Map<string, { label: string | null; open: boolean }>();
  const read = async (collection: string, ids: Set<string>, field: string) => {
    if (!ids.size) return;
    const found = await db.collection(collection).find({ _id: { $in: [...ids].map(id => new ObjectId(id)) } }, { ...queryOptions, projection: { [field]: 1, archivedAt: 1 } }).toArray();
    for (const row of found) names.set(String(row._id), { label: row[field] === undefined || row[field] === null ? null : String(row[field]).slice(0, 200), open: !row.archivedAt });
  };
  await Promise.all([read('products', wanted.products, 'name'), read('orders', wanted.orders, 'orderId'), read('banners', wanted.banners, 'name'), read('users', wanted.users, 'name'),
    ...['categories', 'main_categories', 'subcategories'].map(name => read(name, wanted.categories, 'name'))]);
  return names;
}
const targetsOf = (doc: Document): string[] => Array.isArray(doc.targetIds) ? doc.targetIds.slice(0, 20) : typeof doc.targetId === 'string' ? [doc.targetId] : [];
function groupOf(doc: Document) {
  return doc.area === 'products' ? 'products' as const : doc.area === 'orders' ? 'orders' as const : doc.area === 'categories' ? 'categories' as const : doc.area === 'banners' ? 'banners' as const
    : typeof doc.route === 'string' && doc.route.startsWith('/auth/users/') ? 'users' as const : null;
}
const targetTypes: Record<NonNullable<ReturnType<typeof groupOf>>, Target['type']> = { products: 'product', orders: 'order', categories: 'category', banners: 'banner', users: 'account' };

/** Whether a publish switch put the product on sale or hid it. Older bulk switches did not record it. */
function visibilityOf(key: string, doc: Document): string | null {
  if (key === pharmacySwitch) return typeof doc.live === 'boolean' ? doc.live ? 'Turned a product back on' : 'Turned a product off' : null;
  if (key === 'POST /products/visibility') return typeof doc.live === 'boolean' ? doc.live ? 'Made products live' : 'Hid products' : null;
  if (key === liveSwitch && typeof doc.live === 'boolean') {
    // Hidden already, by a pharmacy: the administrator took it over, and customers saw no change.
    if (Array.isArray(doc.changed) && !doc.changed.some((field: string) => field === 'disabled' || field === 'published')) return 'Kept a product hidden';
    return doc.live ? 'Made a product live' : 'Hid a product';
  }
  if (key !== 'PUT /products/publish/:id' || !Array.isArray(doc.changes)) return null;
  const change = doc.changes.find((item: Document) => item.field === 'published' || item.field === 'disabled');
  return change ? (change.field === 'published' ? change.to === true : change.to !== true) ? 'Made a product live' : 'Hid a product' : null;
}
/** The records behind the counts, newest first. */
export async function readActivityEntries(db: Db, raw: unknown): Promise<ActivityEntries> {
  const parsed = activityEntriesQuerySchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const query = parsed.data, limit = Number(query.limit);
  const docs = await db.collection('staff_activity').aggregate([
    { $match: { $and: [periodMatch(query), withoutPreparation, ...(query.kind ? [kindMatch(query.kind)] : []), ...(query.before ? [{ _id: { $lt: new ObjectId(query.before) } }] : [])] } },
    ...areaStages(query.area), { $sort: { _id: -1 } }, { $limit: limit + 1 },
    { $project: { at: 1, actorId: 1, actorName: 1, storeAccount: 1, method: 1, route: 1, action: 1, area: 1, outcome: 1, targetId: 1, targetIds: 1, items: 1, live: 1, changes: 1, changed: 1 } }], queryOptions).toArray();
  const shown = docs.slice(0, limit), names = await resolveNames(db, shown);
  const items = shown.map(doc => {
    const group = groupOf(doc), key = workKey(doc.method, doc.route), direction = doc.outcome === 'done' ? visibilityOf(key, doc) : null;
    // Which way a product was switched is said in the action, not repeated as two fields.
    const switched = direction ? ['disabled', 'published'] : [], changes = (Array.isArray(doc.changes) ? doc.changes : []).filter(change => !switched.includes(change.field));
    const named = (field: string, value: unknown) => field === 'category' && typeof value === 'string' ? names.get(value)?.label ?? value : value;
    const refused = doc.outcome === 'refused' && String(doc.action).endsWith(' (refused)');
    return { id: String(doc._id), at: doc.at.toISOString(), actorId: String(doc.actorId), actorName: doc.actorName, storeAccount: doc.storeAccount === true,
      action: refused ? String(doc.action).replace(/ \(refused\)$/, '') : direction ?? actionText(String(doc.action), key, doc.area), area: doc.area, outcome: doc.outcome,
      targets: group ? targetsOf(doc).map(id => ({ type: targetTypes[group], id, label: names.get(id)?.label ?? null, open: names.get(id)?.open ?? false })) : [],
      productCount: Array.isArray(doc.targetIds) ? doc.targetIds.length : typeof doc.items === 'number' ? doc.items : null,
      changes: changes.map(change => ({ field: change.field, from: named(change.field, change.from), to: named(change.field, change.to) })),
      changedFields: Array.isArray(doc.changed) ? doc.changed.filter((field: string) => !switched.includes(field) && !changes.some(change => change.field === field)) : null };
  });
  return activityEntriesSchema.parse({ items, next: docs.length > limit ? String(shown.at(-1)!._id) : null });
}
