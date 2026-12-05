import { z } from 'zod';

export const couponCodeSchema = z.string().max(64).trim().toUpperCase().pipe(
  z.string().min(3).max(32).regex(/^[A-Z0-9][A-Z0-9-]*$/).refine(code => !/^AM-[A-F0-9]{24}$/.test(code)),
);
const amount = z.number().int().min(0).max(100_000_000);
const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const idList = (max: number) => z.array(objectId).max(max).default([]);
/** Which basket lines a coupon may discount. Coupons saved before scopes existed have no field and mean "all".
 *  A category scope may name main categories, sections (`categoryIds`, the stored `product.category` records) and
 *  subcategories. `allPlaces` also counts a product's "also listed in" places; rows saved without it match the main
 *  place only, as before. */
export const couponScopeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all') }).strict(),
  z.object({ type: z.literal('products'), productIds: z.array(objectId).min(1).max(200) }).strict(),
  z.object({ type: z.literal('categories'), categoryIds: idList(100), mainCategoryIds: idList(30), subcategoryIds: idList(100), allPlaces: z.boolean().default(false) }).strict()
    .refine(value => value.categoryIds.length + value.mainCategoryIds.length + value.subcategoryIds.length > 0),
]);
/** Always wins over the scope. Category exclusions count every place a product is listed in. */
export const couponExclusionsSchema = z.object({ productIds: idList(200), mainCategoryIds: idList(30), categoryIds: idList(100), subcategoryIds: idList(100) }).strict();
export const noCouponExclusions = (): z.infer<typeof couponExclusionsSchema> => ({ productIds: [], mainCategoryIds: [], categoryIds: [], subcategoryIds: [] });
const rules = z.object({
  code: couponCodeSchema,
  enabled: z.boolean(),
  discount: z.discriminatedUnion('type', [
    z.object({ type: z.literal('fixed'), amountMinor: amount.positive() }).strict(),
    z.object({ type: z.literal('percent'), basisPoints: z.number().int().min(100).max(10000), capMinor: amount.positive().nullable() }).strict(),
  ]),
  minimumMinor: amount,
  maximumUses: z.number().int().min(1).max(1_000_000).nullable(),
  startsAt: z.iso.datetime().transform(value => new Date(value).toISOString()).nullable(),
  endsAt: z.iso.datetime().transform(value => new Date(value).toISOString()).nullable(),
  // Customer-facing copy and listing. Older rows omit these; the defaults keep them valid and unlisted.
  title: z.string().trim().max(80).default(''),
  description: z.string().trim().max(400).default(''),
  scope: couponScopeSchema.default({ type: 'all' }),
  listed: z.boolean().default(false),
  // Defaults describe how rows saved before these rules existed behave.
  exclude: couponExclusionsSchema.default(noCouponExclusions),
  excludeSaleItems: z.boolean().default(false),
  perCustomerLimit: z.number().int().min(1).max(1000).nullable().default(null),
}).strict();
export const couponRecordSchema = rules.extend({ revision: z.number().int().positive(), uses: z.number().int().nonnegative() });
export const couponSaveSchema = rules.extend({ revision: z.number().int().nonnegative() }).refine(
  value => !value.startsAt || !value.endsAt || Date.parse(value.startsAt) < Date.parse(value.endsAt),
  { message: 'The end must be after the start.', path: ['endsAt'] },
);
/** Public "Coupons & offers" list (1mg): live, listed codes only. Product and category ids stay private; the scope type is shown. */
export const publicCouponSchema = z.object({
  code: couponCodeSchema, title: z.string(), description: z.string(),
  discount: rules.shape.discount, minimumMinor: amount, endsAt: z.string().nullable(), scope: z.enum(['all', 'products', 'categories']),
  excludesSaleItems: z.literal(true).optional(), hasExclusions: z.literal(true).optional(),
}).strict();
export const publicCouponListSchema = z.object({ items: z.array(publicCouponSchema).max(20) }).strict();
export type PublicCoupon = z.infer<typeof publicCouponSchema>;
export const couponListQuerySchema = z.object({ after: couponCodeSchema.optional() }).strict();
export const couponListSchema = z.object({ items: z.array(couponRecordSchema), next: couponCodeSchema.nullable() }).strict();
export const appliedCouponSchema = z.object({ code: couponCodeSchema, discountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();
export type CouponRecord = z.infer<typeof couponRecordSchema>;
export type CouponScope = z.infer<typeof couponScopeSchema>;
export type CouponExclusions = z.infer<typeof couponExclusionsSchema>;
export type CouponSave = z.infer<typeof couponSaveSchema>;
/** Admin picker: the three category levels, flat, with each row's parent. */
/** Deleting needs the revision staff were looking at, like an edit. */
export const couponDeleteSchema = z.object({ code: couponCodeSchema, revision: z.number().int().min(1) }).strict();
export const couponDeletedSchema = z.object({ code: couponCodeSchema }).strict();
export const couponCategoryTreeSchema = z.object({ items: z.array(z.object({
  id: objectId, name: z.string(), level: z.enum(['main', 'section', 'subcategory']), parent: objectId.nullable(),
}).strict()).max(2000) }).strict();
export type CouponCategoryOption = z.infer<typeof couponCategoryTreeSchema>['items'][number];
