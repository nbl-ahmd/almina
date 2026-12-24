import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/);
export const activityAreas = ['products', 'categories', 'banners', 'orders', 'accounts', 'whatsapp', 'marketing', 'settings', 'other'] as const;
export const staffActivityQuerySchema = z.object({
  actor: id.optional(), area: z.enum(activityAreas).optional(), before: id.optional(),
  days: z.string().regex(/^(?:[1-9]|[1-8][0-9]|90)$/).default('7'),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).default('50'),
}).strict();
export const staffActivityEntrySchema = z.object({
  id, at: z.iso.datetime(), actorId: id, actorName: z.string().max(100), actorRole: z.enum(['admin', 'user']), storeAccount: z.boolean(),
  action: z.string().max(120), area: z.enum(activityAreas), targetId: id.nullable(), outcome: z.enum(['done', 'refused']),
  fields: z.array(z.string().max(40)).max(30),
  changes: z.array(z.object({ field: z.string().max(40), from: z.union([z.string().max(120), z.number(), z.boolean()]).nullable(), to: z.union([z.string().max(120), z.number(), z.boolean()]).nullable() }).strict()).max(12),
}).strict();
export const staffActivityPageSchema = z.object({
  items: z.array(staffActivityEntrySchema).max(100),
  people: z.array(z.object({ id, name: z.string().max(100), count: z.number().int().min(0), lastAt: z.iso.datetime() }).strict()).max(50),
  next: id.nullable(), days: z.number().int().min(1).max(90),
}).strict();
export type StaffActivityPage = z.infer<typeof staffActivityPageSchema>;
export type StaffActivityEntry = z.infer<typeof staffActivityEntrySchema>;

// ---------------------------------------------------------------- daily counts and detailed entries
// Separate addresses (`activity/summary`, `activity/entries`): the website and the API deploy apart, and the page above is
// strict on both sides. These answers are read leniently, so a field added later never breaks an older website.

/** A calendar day in the UAE (UTC+4, no daylight saving), as YYYY-MM-DD. */
export const uaeDay = (at: Date | number) => new Date(Number(at) + 4 * 3600000).toISOString().slice(0, 10);
export const uaeDayStart = (day: string) => new Date(`${day}T00:00:00.000+04:00`);
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const time = Date.parse(`${value}T00:00:00Z`); return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value); });
export const activityPeriodLimit = 90;
export const activityKinds = ['added', 'edited', 'photos', 'visibility', 'removed', 'imported', 'orders', 'refused'] as const;
export type ActivityKind = (typeof activityKinds)[number];
/** Both days are included. */
const period = { from: dayString, to: dayString, actor: id.optional(), area: z.enum(activityAreas).optional() };
const bounded = (value: { from: string; to: string }) => value.from <= value.to && addDays(value.from, activityPeriodLimit) > value.to;
export const activitySummaryQuerySchema = z.object(period).strict().refine(bounded);
export const activityEntriesQuerySchema = z.object({ ...period, kind: z.enum(activityKinds).optional(), before: id.optional(),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).default('50') }).strict().refine(bounded);

export const activityProductsQuerySchema = z.object({ from: dayString, to: dayString, actor: id.optional(), show: z.enum(['live', 'added', 'waiting']).default('live'),
  limit: z.string().regex(/^(?:[1-9][0-9]{0,2}|[1-4][0-9]{3}|5000)$/).default('50') }).strict().refine(bounded);

const n = z.number().int().min(0).default(0);
export const activityCountsSchema = z.object({
  /** Products created one at a time, and products created or updated by a file import (when the import recorded how many). */
  added: n, imported: n,
  /** Different products, each counted once however often it was saved: details edited, photos changed, shown or hidden, archived. */
  edited: n, photos: n, visibility: n, removed: n,
  /** Different products touched in any way, and every successful product request. */
  products: n, productSaves: n, editSaves: n,
  /** Different orders worked on, and the steps taken on them. */
  orders: n, orderSteps: n,
  categories: n, banners: n, accounts: n, whatsapp: n, marketing: n, settings: n, other: n,
  /** All successful work, without sign-ins, previews and upload preparation. */
  changes: n, refused: n, signIns: n,
  /** Older records that cannot say which product was added, or how many products a bulk change or import touched. */
  unlinkedAdds: n, uncountedBulk: n,
  /** Products on sale for the first time ever, credited to whoever put them live. Each product counts once, so these add up across
   *  days and people. Then: how many of them are still on sale and how many came from a file, products put back on sale, and products added but never put live.
   *  Absent when the API is older than these counts, or could not read them; `added` then comes from the activity log. */
  live: z.number().int().min(0).optional(), liveNow: z.number().int().min(0).optional(), liveImported: z.number().int().min(0).optional(), liveAgain: z.number().int().min(0).optional(), waiting: z.number().int().min(0).optional(),
  /** In the totals only: products made live or added without a record of who did it. They are in none of the counts above. */
  liveUnknown: z.number().int().min(0).optional(), addedUnknown: z.number().int().min(0).optional(),
});
export type ActivityCounts = z.infer<typeof activityCountsSchema>;
const person = z.object({ id, name: z.string().max(100), storeAccount: z.boolean().default(false) });
const worked = person.extend({ counts: activityCountsSchema, firstAt: z.iso.datetime(), lastAt: z.iso.datetime() });
export const activitySummarySchema = z.object({
  from: dayString, to: dayString, recordedSince: z.iso.datetime().nullable(),
  totals: activityCountsSchema,
  people: z.array(worked.extend({ activeDays: n })).max(200),
  /** Every day of the period, oldest first, including days without work. */
  days: z.array(z.object({ day: dayString, counts: activityCountsSchema, people: z.array(worked).max(200) })).max(activityPeriodLimit),
  /** Everyone who can be chosen in the filter: current accounts, and past ones with work in the period. */
  staff: z.array(person).max(400),
});
export type ActivitySummary = z.infer<typeof activitySummarySchema>;
const recorded = z.union([z.string().max(200), z.number(), z.boolean()]).nullable();
const target = z.object({ type: z.enum(['product', 'order', 'category', 'banner', 'account']).catch('product'), id, label: z.string().max(200).nullable(),
  /** False when the record is archived or gone, so there is no page to open. */
  open: z.boolean() });
export const activityEntrySchema = z.object({
  id, at: z.iso.datetime(), actorId: id, actorName: z.string().max(100), storeAccount: z.boolean(),
  action: z.string().max(140), area: z.enum(activityAreas).catch('other'), outcome: z.enum(['done', 'refused']),
  targets: z.array(target).max(20), productCount: z.number().int().min(0).nullable(),
  changes: z.array(z.object({ field: z.string().max(40), from: recorded, to: recorded })).max(12),
  /** Other fields known to have changed, by name only. Null on records that did not note them. */
  changedFields: z.array(z.string().max(40)).max(40).nullable(),
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;
export const activityEntriesSchema = z.object({ items: z.array(activityEntrySchema).max(100), next: id.nullable() });
export type ActivityEntries = z.infer<typeof activityEntriesSchema>;
const productStep = z.object({ at: z.iso.datetime(), by: z.string().max(100).nullable() }).nullable();
export const activityProductsSchema = z.object({
  /** How many match in all, and the size of each list. */
  total: n, live: n, added: n, waiting: n,
  items: z.array(z.object({ id, code: z.string().max(40).nullable(), name: z.string().max(200).nullable(), imported: z.boolean().default(false),
    state: z.enum(['live', 'hidden', 'removed']), added: productStep, live: productStep })).max(5000),
});
export type ActivityProducts = z.infer<typeof activityProductsSchema>;
