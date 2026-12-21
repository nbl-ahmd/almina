import type { RequestHandler } from 'express';
import { ObjectId, type Db, type Document } from 'mongodb';
import { staffActivityPageSchema, staffActivityQuerySchema, type activityAreas, type Staff, type StaffActivityPage } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { queryOptions, type GetDb } from '../../database.js';
import { readSessionCookie } from '../auth/cookies.js';

type Area = (typeof activityAreas)[number];
type Change = { field: string; from: string | number | boolean | null; to: string | number | boolean | null };
const writes = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const retentionMs = 730 * 24 * 60 * 60 * 1000;
const secretName = /pass|secret|token|key|otp|code|signature/i;
const orderStatuses = new Set(['pending', 'confirmed', 'packed', 'dispatched', 'cancelled', 'refunded']);
/** Frequent, automatic or personal-to-the-device requests that say nothing about work done. */
export const quiet = /^\/orders\/(?:subscribe|notifications|notification-settings|events|stream)|^\/auth\/(?:me|logout-all)|^\/devices(?:\/|$)/;

/** The path without ids, so "PUT /products/:id" is one thing however many products there are. */
export function activityRoute(url: string) {
  const path = (url.split('?')[0] ?? '').replace(/^\/api(?:\/v1)?(?:\/admin)?/, '') || '/';
  return path.replace(/[a-f0-9]{24}/gi, ':id').replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi, ':uuid').replace(/\/+$/, '') || '/';
}
const areaOf = (route: string): Area => {
  const first = route.split('/')[1] ?? '';
  return first === 'products' || first === 'media' || first === 'batch' || first === 'catalog-import' || first === 'recovery' ? 'products'
    : first === 'category' || first === 'taxonomy' ? 'categories' : first === 'banners' ? 'banners' : first === 'orders' ? 'orders'
    : first === 'auth' ? 'accounts' : first === 'whatsapp' ? 'whatsapp' : first === 'marketing' ? 'marketing'
    : ['store', 'growth', 'search', 'tax-issuers', 'review-requests', 'wholesale'].includes(first) ? 'settings' : 'other';
};
const labels: [string, RegExp, string][] = [
  ['POST', /^\/products$/, 'Added a product'], ['PUT', /^\/products\/:id$/, 'Edited a product'], ['DELETE', /^\/products\/:id$/, 'Deleted a product'],
  ['PUT', /^\/products\/publish\/:id$/, 'Published or hid a product'], ['POST', /^\/products\/(?:visibility|type)$/, 'Changed several products at once'],
  ['POST', /^\/media\/products\//, 'Uploaded product photos'], ['POST', /^\/batch$/, 'Changed products in bulk'],
  ['POST', /^\/(?:catalog-import|recovery)\//, 'Imported products'],
  ['POST', /^\/category$/, 'Added a category'], ['PUT', /^\/category\//, 'Edited a category'], ['DELETE', /^\/category\//, 'Deleted a category'],
  ['POST', /^\/taxonomy\//, 'Changed the category tree'], ['PUT', /^\/taxonomy\//, 'Changed the category tree'], ['DELETE', /^\/taxonomy\//, 'Changed the category tree'],
  ['POST', /^\/banners/, 'Published a banner'], ['DELETE', /^\/banners\//, 'Removed a banner'],
  ['POST', /^\/orders\/:id\/confirm$/, 'Confirmed an order'], ['POST', /^\/orders\/:id\/pack$/, 'Packed an order'], ['POST', /^\/orders\/:id\/adjust$/, 'Adjusted an order'],
  ['PUT', /^\/orders\/cancel\/:id$/, 'Cancelled an order'], ['PUT', /^\/orders\/edit\/:id$/, 'Edited an order'], ['PUT', /^\/orders\/:id\/(?:branch|routing)$/, 'Moved an order to a branch'],
  ['PUT', /^\/orders\/:id$/, 'Updated an order'], ['POST', /^\/growth\/order-costs$/, 'Recorded order costs'],
  ['POST', /^\/auth\/login$/, 'Signed in'], ['POST', /^\/auth\/logout$/, 'Signed out'], ['POST', /^\/auth\/signup$/, 'Created an administrator account'],
  ['DELETE', /^\/auth\/users\/:id$/, 'Deactivated an account'], ['PUT', /^\/auth\/users\/:id\/assignment$/, 'Assigned an account to a branch'],
  ['POST', /^\/auth\/branch/, 'Changed branch accounts'], ['PUT', /^\/auth\/order-routing$/, 'Changed order routing'],
  ['PUT', /^\/store\/status$/, 'Changed the shop status'], ['POST', /^\/whatsapp\//, 'Sent a WhatsApp message'],
];
function describe(method: string, route: string, body: unknown) {
  const hit = labels.find(([verb, pattern]) => verb === method && pattern.test(route));
  const status = body && typeof body === 'object' && 'status' in body && typeof body.status === 'string' && orderStatuses.has(body.status) ? body.status : null;
  if (hit) return hit[0] === 'PUT' && hit[2] === 'Updated an order' && status ? `Moved an order to ${status}` : hit[2];
  const area = areaOf(route);
  return `${method === 'DELETE' ? 'Removed' : 'Changed'} ${area === 'other' ? 'settings' : area}`;
}
/** The names of what the request carried, never their values (a few are recorded separately as changes) and never secrets. */
function bodyFields(body: unknown): string[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  return Object.keys(body).filter(key => key.length <= 40 && !secretName.test(key)).slice(0, 30);
}
const trackedProduct = { price: 1, salePrice: 1, sale: 1, stock: 1, disabled: 1, published: 1, name: 1, category: 1 };
const scalar = (value: unknown): string | number | boolean | null => typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'boolean' ? value
  : typeof value === 'string' ? value.slice(0, 120) : value instanceof ObjectId ? String(value) : null;
async function snapshot(db: Db, id: string): Promise<Document | null> {
  return db.collection('products').findOne({ _id: new ObjectId(id) }, { ...queryOptions, projection: trackedProduct }).catch(() => null);
}
function differences(before: Document | null, after: Document | null): Change[] {
  if (!before || !after) return [];
  return Object.keys(trackedProduct).flatMap(field => {
    const from = scalar(before[field]), to = scalar(after[field]);
    return from === to ? [] : [{ field, from, to }];
  }).slice(0, 12);
}
const productWrite = /^\/products\/(?:publish\/)?:id$/;

/** Writes down who did what for every staff change, once, after the answer has gone out. It never delays or fails the change:
 *  a record that cannot be written is logged as a warning and the work goes through. Sign-in failures are recorded only for
 *  accounts that exist, which the sign-in limits already bound. Customers, visitors and webhooks never match a staff session. */
export function staffActivity(options: { auth: { authenticate(token: string | undefined): Promise<Staff> }; getDb: GetDb; logger: { log(level: 'warn', event: string): void }; development?: boolean }): RequestHandler {
  return (req, res, next) => {
    if (!writes.has(req.method)) return next();
    const route = activityRoute(req.originalUrl);
    if (quiet.test(route)) return next();
    void (async () => {
      const login = req.method === 'POST' && route === '/auth/login';
      const token = readSessionCookie(req.headers, options.development);
      let actor: Staff | null = null, before: Document | null = null, targetId: string | null = null;
      try {
        if (!login && token) actor = await options.auth.authenticate(token);
        targetId = /[a-f0-9]{24}/i.exec(req.originalUrl.split('?')[0] ?? '')?.[0]?.toLowerCase() ?? null;
        if (actor && targetId && req.method !== 'POST' && productWrite.test(route)) before = await snapshot(await options.getDb(), targetId);
      } catch { /* A request without a staff session is not recorded. */ }
      if (!login && !actor) return;
      res.once('finish', () => {
        void (async () => {
          try {
            const done = res.statusCode >= 200 && res.statusCode < 400, refused = res.statusCode === 401 || res.statusCode === 403;
            if (!done && !refused) return;
            const db = await options.getDb();
            let who = actor;
            if (login) {
              const username = (req.body as { username?: unknown } | undefined)?.username;
              if (typeof username !== 'string' || username.length > 100) return;
              const doc = await db.collection('users').findOne({ username }, { ...queryOptions, projection: { name: 1, role: 1 } });
              if (!doc || (doc.role !== 'admin' && doc.role !== 'user')) return;
              who = { id: String(doc._id), username, name: String(doc.name ?? username), role: doc.role, cities: [] };
            }
            if (!who) return;
            const body = req.body as unknown;
            const status = body && typeof body === 'object' && 'status' in body && typeof body.status === 'string' && orderStatuses.has(body.status) ? body.status : null;
            const changes: Change[] = status ? [{ field: 'status', from: null, to: status }] : [];
            if (before && done) changes.push(...differences(before, await snapshot(db, targetId!)));
            const at = new Date();
            await db.collection('staff_activity').insertOne({ at, actorId: new ObjectId(who.id), actorName: who.name.slice(0, 100), actorUsername: who.username.slice(0, 100),
              actorRole: who.role, storeAccount: who.accountType === 'branch', ...(who.branchId ? { branchId: who.branchId } : {}),
              method: req.method, route, area: areaOf(route), action: describe(req.method, route, body) + (login && refused ? ' (refused)' : ''),
              targetId, status: res.statusCode, outcome: done ? 'done' : 'refused', fields: bodyFields(body),
              changes, requestId: typeof res.locals?.requestId === 'string' ? res.locals.requestId : null, expiresAt: new Date(at.getTime() + retentionMs) }, queryOptions);
          } catch { options.logger.log('warn', 'activity_record_failed'); }
        })();
      });
    })().finally(() => next());
  };
}

/** One page of activity, newest first, with how much each person did in the same window. Owners only; the route checks that. */
export async function readStaffActivity(db: Db, raw: unknown, now = new Date()): Promise<StaffActivityPage> {
  const parsed = staffActivityQuerySchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const query = parsed.data, days = Number(query.days), limit = Number(query.limit), since = new Date(now.getTime() - days * 86400000);
  const match: Document = { at: { $gte: since }, ...(query.actor ? { actorId: new ObjectId(query.actor) } : {}), ...(query.area ? { area: query.area } : {}),
    ...(query.before ? { _id: { $lt: new ObjectId(query.before) } } : {}) };
  const [docs, people] = await Promise.all([
    db.collection('staff_activity').find(match, queryOptions).sort({ _id: -1 }).limit(limit + 1).toArray(),
    db.collection('staff_activity').aggregate([{ $match: { at: { $gte: since }, outcome: 'done', route: { $nin: ['/auth/login', '/auth/logout'] } } },
      { $group: { _id: '$actorId', count: { $sum: 1 }, lastAt: { $max: '$at' }, name: { $last: '$actorName' } } }, { $sort: { count: -1 } }, { $limit: 50 }], queryOptions).toArray(),
  ]);
  const shown = docs.slice(0, limit);
  return staffActivityPageSchema.parse({
    items: shown.map(doc => ({ id: String(doc._id), at: doc.at.toISOString(), actorId: String(doc.actorId), actorName: doc.actorName, actorRole: doc.actorRole,
      storeAccount: doc.storeAccount === true, action: doc.action, area: doc.area, targetId: doc.targetId ?? null, outcome: doc.outcome,
      fields: Array.isArray(doc.fields) ? doc.fields : [], changes: Array.isArray(doc.changes) ? doc.changes : [] })),
    people: people.map(row => ({ id: String(row._id), name: row.name, count: row.count, lastAt: row.lastAt.toISOString() })),
    next: docs.length > limit ? String(shown.at(-1)!._id) : null, days });
}
