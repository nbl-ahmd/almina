import { z } from 'zod';

/** The product list of a pharmacy (branch) login: what is in stock, and one switch. All pharmacies share the main stock, so
 *  turning a product off stops its sale to every customer. Prices and product content are never part of these records. */
export const pharmacyViews = ['all', 'on', 'off', 'outofstock'] as const;
export type PharmacyView = (typeof pharmacyViews)[number];
export const pharmacyViewLabels: Record<PharmacyView, string> = { all: 'All', on: 'Turned on', off: 'Turned off', outofstock: 'Out of stock' };

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const count = z.number().int().min(0);
const wholeNumber = (minimum: number, maximum: number) => z.union([z.number(), z.string().regex(/^\d{1,6}$/).transform(Number)]).pipe(z.number().int().min(minimum).max(maximum));
export const pharmacyListQuerySchema = z.object({
  view: z.enum(pharmacyViews).default('all'),
  q: z.string().trim().min(1).max(80).optional(),
  category: objectId.optional(),
  limit: wholeNumber(1, 50).default(25),
  offset: wholeNumber(0, 100000).default(0),
}).strict();
export type PharmacyListQuery = z.infer<typeof pharmacyListQuerySchema>;

export const pharmacyProductSchema = z.object({
  id: objectId, productId: z.string(), name: z.string(), brand: z.string(), category: z.string(), barcode: z.string(),
  stock: z.number().nullable(), image: z.string().nullable(), available: z.boolean(),
  /** Present while a pharmacy keeps the product off. */
  turnedOff: z.object({ by: z.string(), at: z.iso.datetime() }).strict().nullable(),
}).strict();
export type PharmacyProduct = z.infer<typeof pharmacyProductSchema>;
export const pharmacyProductListSchema = z.object({
  items: z.array(pharmacyProductSchema).max(50), total: count, offset: count,
  counts: z.record(z.enum(pharmacyViews), count),
  categories: z.array(z.object({ id: objectId, name: z.string() }).strict()).max(500),
}).strict();
export type PharmacyProductList = z.infer<typeof pharmacyProductListSchema>;

/** States the wanted position, never "flip", so a repeated or late request cannot undo someone else's change. */
export const pharmacyAvailabilitySchema = z.object({ id: objectId, available: z.boolean() }).strict();
export const pharmacyAvailabilityResultSchema = z.object({ id: objectId, available: z.boolean(), changed: z.boolean() }).strict();
export type PharmacyAvailabilityResult = z.infer<typeof pharmacyAvailabilityResultSchema>;
