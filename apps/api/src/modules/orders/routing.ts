import { z } from 'zod';
import { ObjectId, type Db, type Document, type Filter, type ClientSession } from 'mongodb';
import { deliveryEmirates, orderRoutingSchema, areaKey, areaReplacements, rakEmirateKeys, rakDeliveryAreas, resolveDeliveryArea, routingDecision, routeOrder, type OrderRouting, type RoutingStamp, type Staff } from '@almina/contracts';
import { historicalStatus } from './status.js';
import { HttpError } from '../../errors.js';
const options = { maxTimeMS: 3000 };
const otherEmirateKeys = deliveryEmirates.filter(value => !rakEmirateKeys.includes(areaKey(value))).flatMap(value => [areaKey(value), areaKey(value + ' Emirate')]);
export async function readOrderRouting(db: Db, session?: ClientSession): Promise<OrderRouting> {
  const row = await db.collection<Document & { _id: string }>('growth_settings').findOne({ _id: 'order-routing' }, { ...options, ...(session ? { session } : {}) });
  return orderRoutingSchema.parse(row ? { revision: row.revision, active: row.active, mode: row.mode, branches: row.branches, fallbackBranchId: row.fallbackBranchId } : {});
}
export function orderArea(order: Document): string | null {
  if (order.routing?.version === 1) return rakDeliveryAreas.some(area => area.id === order.routing.areaId) ? order.routing.areaId : null;
  return resolveDeliveryArea(order.customer ?? {});
}
export function presentRouting(order: Document, policy: OrderRouting) {
  const stamp = order.branchRouting;
  if (stamp?.version === 1) {
    const branch = policy.branches.find(row => row.id === stamp.branchId);
    const area = typeof stamp.areaId === 'string' ? rakDeliveryAreas.find(row => row.id === stamp.areaId)?.name : undefined;
    return { areaId: stamp.areaId ?? null, areaLabel: order.deliveryAssignment?.zoneName ?? area ?? 'Unrecognized delivery area', branchId: stamp.branchId ?? null,
      branchName: branch?.name ?? (stamp.branchId ? 'Removed branch' : 'Administrator inbox'),
      // Same review queue as before: an unrecognised area still needs an address check, whichever branch received it.
      needsReview: (stamp.areaId ?? null) === null && ['default', 'priority', 'admin'].includes(stamp.rule) && !(order.routing?.reviewedAt instanceof Date) && !(typeof order.customer?.emirate === 'string' && otherEmirateKeys.includes(areaKey(order.customer.emirate))), revision: Number.isSafeInteger(stamp.revision) ? stamp.revision : 0,
      rule: stamp.rule, reason: typeof stamp.reason === 'string' ? stamp.reason.slice(0, 300) : '', mode: stamp.mode, decidedAt: stamp.decidedAt instanceof Date ? stamp.decidedAt.toISOString() : null };
  }
  if(order.deliveryAssignment?.branchId) return {areaId:null,areaLabel:order.deliveryAssignment.zoneName,branchId:order.deliveryAssignment.branchId,branchName:policy.branches.find(branch=>branch.id===order.deliveryAssignment.branchId)?.name??order.deliveryAssignment.branchName,needsReview:false,revision:0};
  const areaId = orderArea(order);
  const otherEmirate = typeof order.customer?.emirate === 'string' && otherEmirateKeys.includes(areaKey(order.customer.emirate));
  return { ...routingDecision(areaId, policy), ...(areaId === null && (otherEmirate || order.routing?.reviewedAt instanceof Date) ? { needsReview: false, areaLabel: otherEmirate ? 'Other delivery areas' : 'Verified unlisted area' } : {}), revision: Number.isSafeInteger(order.routing?.revision) ? order.routing.revision : 0 };
}
function mongoKey(field: string): Document {
  let expression: Document = { $toLower: { $trim: { chars: ' \t\r\n', input: { $cond: [{ $eq: [{ $type: field }, 'string'] }, field, ''] } } } };
  for (const [find, replacement] of areaReplacements) expression = { $replaceAll: { input: expression, find, replacement } };
  return expression;
}
// Same exact-alias resolver as resolveDeliveryArea, for pre-migration orders. No fuzzy authorization and no external lookups.
// A name shared by several areas resolves to none, so it never grants access.
function unambiguousAreaKeys(areaIds: string[]): string[] {
  const owners = new Map<string, Set<string>>(), wanted = new Set(areaIds);
  for (const area of rakDeliveryAreas) for (const name of [area.name, ...area.aliases]) {
    const key = areaKey(name); owners.set(key, (owners.get(key) ?? new Set<string>()).add(area.id));
  }
  return [...owners].flatMap(([key, ids]) => ids.size === 1 && wanted.has([...ids][0]!) ? [key] : []);
}
/** Whether an order's area is in the set (or outside it, with `complement`). The legacy branch tests the typed name against
 *  the set's names, normalising it once: repeating that per area made each query over 130 KB, billed on every staff read. */
export function areaScope(areaIds: string[], complement = false): Filter<Document> {
  const typed: Document = { $and: [{ $in: [mongoKey('$customer.emirate'), rakEmirateKeys] }, { $in: [mongoKey('$customer.city'), unambiguousAreaKeys(areaIds)] }] };
  return { $or: [
    { 'routing.version': 1, 'routing.areaId': { [complement ? '$nin' : '$in']: areaIds } },
    { 'routing.version': { $ne: 1 }, $expr: complement ? { $not: [typed] } : typed },
  ] };
}
export function addressReviewScope(): Filter<Document> {
  return { $and: [{ deliveryAssignment: { $exists: false } }, areaScope(rakDeliveryAreas.map(area => area.id), true), { 'routing.reviewedAt': { $exists: false } }, { $expr: { $not: [{ $in: [mongoKey('$customer.emirate'), otherEmirateKeys] }] } }] };
}
/** Branch policy replaces legacy city text only after an explicit administrator activation. */
export async function branchOrderFilter(db: Db, user: Staff, legacy: Filter<Document>, session?: ClientSession): Promise<Filter<Document>> {
  if (user.role === 'admin') return legacy;
  const policy = await readOrderRouting(db, session);
  // A stamped decision (or a polygon assignment) is the owner. Only orders that predate stamping fall back to the legacy rules below.
  const assigned = user.branchId ? { $or: [{ 'branchRouting.branchId': user.branchId }, { 'deliveryAssignment.branchId': user.branchId }] } : { _id: { $in: [] } };
  const unstamped = { branchRouting: { $exists: false }, deliveryAssignment: { $exists: false } };
  const branch = policy.branches.find(value => value.id === user.branchId);
  // Geo rules off: every active branch sees every order. A paused branch only keeps its own.
  if (policy.mode === 'all' && branch && branch.enabled !== false) return {};
  if (!policy.active) return user.branchId ? { $or: [assigned, { $and: [legacy, unstamped] }] } : { ...legacy, ...unstamped };
  if (!branch || branch.enabled === false) return assigned;
  const specific = areaScope(branch.areaIds);
  const fallback = branch.id === policy.fallbackBranchId ? areaScope(policy.branches.filter(value=>value.enabled!==false).flatMap(value => value.areaIds), true) : undefined;
  const named = fallback ? { $or: [specific, fallback] } : specific;
  return { $or: [assigned, { $and: [named, unstamped] }] };
}
/** Branches that may be given a new order: enabled and holding at least one active receiving login. */
export async function eligibleBranchIds(db: Db, policy: OrderRouting, session?: ClientSession): Promise<Set<string>> {
  const ids = policy.branches.filter(branch => branch.enabled !== false).map(branch => branch.id);
  if (!ids.length) return new Set();
  const rows = await db.collection('users').find({ role: 'user', disabled: { $ne: true }, branchId: { $in: ids } }, { ...options, ...(session ? { session } : {}), projection: { branchId: 1 } }).limit(1001).toArray();
  if (rows.length > 1000) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
  return new Set(rows.map(row => String(row.branchId)));
}
/** Decided once, inside the checkout transaction, and stored on the order. A replay returns the stored order and never decides again. */
export async function stampOrderRouting(db: Db, session: ClientSession, input: { customer: { city?: unknown; emirate?: unknown; coordinates?: { latitude: number; longitude: number } | undefined }; delivery?: { branchId: string; zoneName?: string } | undefined }): Promise<(RoutingStamp & { revision: 0; decidedAt: Date }) | null> {
  const policy = await readOrderRouting(db, session), areaId = resolveDeliveryArea(input.customer), decidedAt = new Date();
  if (input.delivery?.branchId) return { version: 1, branchId: input.delivery.branchId, rule: 'zone', reason: `Inside delivery zone ${input.delivery.zoneName ?? ''}`.trim() + '.', mode: policy.mode, policyRevision: policy.revision, areaId, trace: [`zone:${input.delivery.branchId}`], revision: 0, decidedAt };
  if (policy.mode === 'legacy') return null;
  const stamp = routeOrder({ policy, eligible: await eligibleBranchIds(db, policy, session), areaId, point: input.customer.coordinates });
  return { ...stamp, revision: 0, decidedAt };
}
export async function routingRecipients(db: Db, order: Document): Promise<Filter<Document>> {
  const policy = await readOrderRouting(db);
  const stamp = order.branchRouting;
  if (stamp?.version === 1) {
    const everyone = stamp.rule === 'all' && policy.mode === 'all';
    const open = policy.branches.filter(branch => branch.enabled !== false).map(branch => branch.id);
    return { disabled: { $ne: true }, subscription: { $type: 'object' }, $or: [{ role: 'admin' }, ...(everyone ? [{ role: 'user', branchId: { $in: open } }] : stamp.branchId ? [{ role: 'user', branchId: stamp.branchId }] : [])] };
  }
  const branchId = order.deliveryAssignment?.branchId ?? routingDecision(orderArea(order), policy).branchId;
  return { disabled: { $ne: true }, subscription: { $type: 'object' }, $or: [
    { role: 'admin' }, ...((policy.active || order.deliveryAssignment) ? branchId ? [{ role: 'user', branchId }] : [] : typeof order.customer?.city === 'string' ? [{ role: 'user', cities: order.customer.city }] : []),
  ] };
}
export async function assertBranchAssignment(db: Db, branchId: string | null | undefined, role: string, session?: ClientSession) {
  const policy = await readOrderRouting(db, session);
  if (branchId && !policy.branches.some(branch => branch.id === branchId)) throw new HttpError(400, 'INVALID_REQUEST');
  if (policy.active && role === 'user' && !branchId) throw new HttpError(400, 'INVALID_REQUEST');
}
export async function routingHealth(db: Db) {
  const policy = await readOrderRouting(db);
  const counts = await db.collection('users').aggregate<{ _id: string | null; count: number }>([
    { $match: { role: 'user', disabled: { $ne: true } } }, { $group: { _id: '$branchId', count: { $sum: 1 } } }, { $limit: 100 },
  ], options).toArray();
  return { ...policy, staffing: policy.branches.map(branch => ({ branchId: branch.id, count: counts.find(row => row._id === branch.id)?.count ?? 0 })),
    legacyStaff: counts.filter(row => !policy.branches.some(branch => branch.id === row._id)).reduce((sum, row) => sum + row.count, 0) };
}
export async function repairOrderArea(db: Db, orderId: string, raw: unknown, actor: string) {
  const parsed = z.object({ areaId: z.string().refine(value => rakDeliveryAreas.some(area => area.id === value)).nullable(), revision: z.number().int().nonnegative(), reason: z.string().trim().min(5).max(500) }).strict().safeParse(raw);
  if (!parsed.success || !ObjectId.isValid(orderId)) throw new HttpError(400, 'INVALID_REQUEST');
  const session = db.client.startSession();
  try { await session.withTransaction(async () => {
    if (!ObjectId.isValid(actor) || !await db.collection('users').findOne({ _id: new ObjectId(actor), role: 'admin', disabled: { $ne: true } }, { ...options, session })) throw new HttpError(403, 'FORBIDDEN');
    const order = await db.collection('orders').findOne({ _id: new ObjectId(orderId) }, { ...options, session });
    if (!order) throw new HttpError(404, 'NOT_FOUND');
    if(order.deliveryAssignment)throw new HttpError(409,'INVALID_TRANSITION');
    if ((order.routing?.revision ?? 0) !== parsed.data.revision) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
    await db.collection('orders').updateOne({ _id: order._id }, { $set: { routing: { version: 1, areaId: parsed.data.areaId, revision: parsed.data.revision + 1, reviewedAt: new Date(), reviewedBy: actor } } }, { ...options, session });
    await db.collection('order_routing_audit').insertOne({ orderId: order._id, actor, before: orderArea(order), after: parsed.data.areaId, reason: parsed.data.reason, createdAt: new Date() }, { session });
    // A routing review is a new staff alert, never another customer confirmation email.
    if (['pending', 'confirmed', 'packed'].includes(historicalStatus(order))) await db.collection<Document & { _id: string }>('order_outbox').insertOne({
      _id: `routing-review:${orderId}:${parsed.data.revision + 1}`, orderId: order._id, kind: 'staff-routing-review',
      state: 'not_required', pushState: 'pending', createdAt: new Date(),
    }, { session });
  }); } finally { await session.endSession(); }
  return { message: 'Delivery area reviewed' };
}
