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
