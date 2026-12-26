import { z } from 'zod';

/** Where an order came from, as stored with the shopper's permission. `recorded: false` covers a direct visit, no permission and older orders alike. */
export const orderSourceSchema = z.object({ recorded: z.boolean(), source: z.string().nullable(), medium: z.string().nullable(), campaign: z.string().nullable(), referrerDomain: z.string().nullable() }).strict();
export type OrderSource = z.infer<typeof orderSourceSchema>;

export const customerListQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25), offset: z.coerce.number().int().min(0).max(10000).default(0),
  q: z.string().trim().min(1).max(80).optional(), show: z.enum(['all', 'ordered', 'no-order', 'offers']).default('all') }).strict();
export type CustomerListQuery = z.infer<typeof customerListQuerySchema>;

const when = z.iso.datetime().nullable();
export const customerListSchema = z.object({
  summary: z.object({ customers: z.number().int(), newThisWeek: z.number().int(), signedInThisWeek: z.number().int(), emailOffers: z.number().int(), whatsappOffers: z.number().int(), waitingReminders: z.number().int() }).strict(),
  items: z.array(z.object({ id: z.string().regex(/^[a-f0-9]{24}$/), name: z.string().nullable(), email: z.string(), mobile: z.string().nullable(), provider: z.enum(['google', 'email']).nullable(),
    createdAt: when, lastLoginAt: when, emailOffers: z.boolean(), whatsappOffers: z.boolean(), orders: z.number().int(), spentMinor: z.number().int(), lastOrderAt: when, lastOrderSource: orderSourceSchema.nullable() }).strict()),
}).strict();
export type CustomerList = z.infer<typeof customerListSchema>;
