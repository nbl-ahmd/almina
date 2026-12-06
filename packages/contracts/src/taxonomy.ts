import { z } from 'zod';

/** Three storefront levels. A **section** is an existing `categories` record, so `product.category`, coupons, wholesale
 *  assignments, imports and analytics keep their meaning. **Main categories** group sections and are never stored on a
 *  product. **Subcategories** sit under one section; a product may name one in the optional `product.subcategory`. */
export const taxonomyLevels = ['main', 'section', 'subcategory'] as const;
export type TaxonomyLevel = (typeof taxonomyLevels)[number];

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
export const taxonomyNameSchema = z.string().trim().min(1).max(80);
/** An empty Arabic name removes it, and the English name is shown. */
const arabicName = z.string().trim().max(80);

/** Search-page copy staff write for one category page. Plain text only: the shop renders paragraphs, `##` headings, `-`
 *  lists and links to its own pages (`[words](/categories/…)`), never HTML. Empty values fall back to generated text. */
export const taxonomySeoLimits = { title: 70, description: 170, h1: 80, body: 3000 } as const;
const noMarkup = (value: string) => !/<\/?[a-z!]/i.test(value) && !/\]\((?!\/(?!\/))/i.test(value);
const seoText = (max: number) => z.string().trim().max(max).refine(noMarkup, 'Plain text only; links must start with /');
export const taxonomySeoSchema = z.object({
  title: seoText(taxonomySeoLimits.title), description: seoText(taxonomySeoLimits.description),
  h1: seoText(taxonomySeoLimits.h1), body: seoText(taxonomySeoLimits.body),
}).partial().strict();
export type TaxonomySeo = z.infer<typeof taxonomySeoSchema>;
/** Sent whole: a field left out is removed, so the form and the stored copy never drift apart. */
export const taxonomySeoUpdateSchema = z.object({ level: z.enum(taxonomyLevels), id: objectId, seo: taxonomySeoSchema }).strict();

export const mainCategorySchema = z.object({
  _id: objectId, name: z.string().min(1), nameAr: z.string().optional(), position: z.number().optional(),
  disabled: z.boolean().optional(), iconImage: z.string().optional(), bannerImage: z.string().optional(), seo: taxonomySeoSchema.optional(),
  /** Staff only. */
  sectionCount: z.number().int().nonnegative().optional(),
});
export type MainCategory = z.infer<typeof mainCategorySchema>;
export const taxonomySectionSchema = z.object({
  _id: objectId, name: z.string().min(1), nameAr: z.string().optional(), mainCategory: objectId.optional(), position: z.number().optional(),
  disabled: z.boolean().optional(), image: z.string().optional(), cloudinaryImages: z.array(z.string()).optional(),
  hiddenWithMain: z.boolean().optional(), productCount: z.number().int().nonnegative().optional(), seo: taxonomySeoSchema.optional(),
  /** Staff only: products listed here with no subcategory chosen. */
  unassignedCount: z.number().int().nonnegative().optional(),
  /** Shoppers' reads only: nothing is on sale in it, so menus under main categories do not offer it. */
  empty: z.boolean().optional(),
});
export type TaxonomySection = z.infer<typeof taxonomySectionSchema>;
export const subcategorySchema = z.object({
  _id: objectId, category: objectId, name: z.string().min(1), nameAr: z.string().optional(), position: z.number().optional(),
  disabled: z.boolean().optional(), cloudinaryImages: z.array(z.string()).optional(), productCount: z.number().int().nonnegative().optional(), seo: taxonomySeoSchema.optional(),
  /** Shoppers' reads only: nothing is on sale in it, so the shop offers no tile for it. Its address still works. */
  empty: z.boolean().optional(),
});
export type Subcategory = z.infer<typeof subcategorySchema>;
export type Taxonomy = { mainCategories: MainCategory[]; sections: TaxonomySection[]; subcategories: Subcategory[];
  /** Staff reads with counts only: the suggested starting tree can still be added. */
  starterAvailable?: boolean | undefined };

export const mainCategoryCreateSchema = z.object({ name: taxonomyNameSchema, nameAr: arabicName.optional() }).strict();
export const mainCategoryUpdateSchema = z.object({ name: taxonomyNameSchema.optional(), nameAr: arabicName.optional(), hidden: z.boolean().optional() }).strict();
export const sectionCreateSchema = z.object({ name: taxonomyNameSchema, nameAr: arabicName.optional(), mainCategory: objectId.optional() }).strict();
/** An empty `mainCategory` takes the section out of its main category. Section visibility uses the category switch. */
export const sectionUpdateSchema = z.object({ name: taxonomyNameSchema.optional(), nameAr: arabicName.optional(), mainCategory: z.union([objectId, z.literal('')]).optional() }).strict();
export const subcategoryCreateSchema = z.object({ category: objectId, name: taxonomyNameSchema, nameAr: arabicName.optional() }).strict();
export const subcategoryUpdateSchema = z.object({ category: objectId.optional(), name: taxonomyNameSchema.optional(), nameAr: arabicName.optional(), hidden: z.boolean().optional() }).strict();
/** The complete list of one group, in the wanted order. `parent` is the main category of sections ('' for sections in no
 *  main category) or the section of subcategories. */
export const taxonomyOrderSchema = z.discriminatedUnion('level', [
  z.object({ level: z.literal('main'), ids: z.array(objectId).min(1).max(200) }).strict(),
  z.object({ level: z.literal('section'), parent: z.union([objectId, z.literal('')]), ids: z.array(objectId).min(1).max(500) }).strict(),
  z.object({ level: z.literal('subcategory'), parent: objectId, ids: z.array(objectId).min(1).max(500) }).strict(),
]);
export const taxonomyImageSlots = ['icon', 'banner', 'tile'] as const;
export const taxonomyImageRemoveSchema = z.discriminatedUnion('level', [
  z.object({ level: z.literal('main'), id: objectId, slot: z.enum(['icon', 'banner']) }).strict(),
  z.object({ level: z.literal('subcategory'), id: objectId, slot: z.literal('tile') }).strict(),
]);
export const subcategoryAssignLimit = 100;
/** Sets or clears ('') the subcategory of products already in one section. It never moves a product between sections. */
export const subcategoryAssignSchema = z.object({
  category: objectId, subcategory: z.union([objectId, z.literal('')]),
  ids: z.array(objectId).min(1).max(subcategoryAssignLimit).refine(ids => new Set(ids).size === ids.length),
}).strict();
export const subcategoryAssignResultSchema = z.object({
  results: z.array(z.object({ id: objectId, ok: z.boolean(), changed: z.boolean(), reason: z.string().max(200).optional() }).strict()).max(subcategoryAssignLimit),
}).strict();
export type SubcategoryAssignResult = z.infer<typeof subcategoryAssignResultSchema>;

/** Moves products from any place to one section, optionally into one of its subcategories. Only `category` and
 *  `subcategory` change: price, stock and visibility never do. `dryRun` reports what would change and writes nothing. */
export const productMoveSchema = z.object({
  category: objectId, subcategory: z.union([objectId, z.literal('')]).default(''), dryRun: z.boolean().default(false),
  ids: z.array(objectId).min(1).max(subcategoryAssignLimit).refine(ids => new Set(ids).size === ids.length),
}).strict();
export const productMoveResultSchema = z.object({
  /** Names this change in the audit trail, so it can be undone as one. Empty for a preview or when nothing changed. */
  batch: z.string().max(40),
  dryRun: z.boolean(),
  /** Products that change, and how many of those leave their section (which changes coupon and wholesale scope). */
  changed: z.number().int().nonnegative(), sectionChanges: z.number().int().nonnegative(),
  results: z.array(z.object({ id: objectId, ok: z.boolean(), changed: z.boolean(), reason: z.string().max(200).optional() }).strict()).max(subcategoryAssignLimit),
}).strict();
export type ProductMoveResult = z.infer<typeof productMoveResultSchema>;
export const productMoveUndoSchema = z.object({ batch: z.string().regex(/^[a-f0-9]{24}$/i) }).strict();

/** Extra places a product is listed, besides its main section (`product.category`) and subcategory. A placement names a
 *  section and, optionally, one of that section's subcategories. */
export const productPlacementLimit = 10;
export const productPlacementSchema = z.object({ category: objectId, subcategory: objectId.optional() }).strict();
export type ProductPlacement = z.infer<typeof productPlacementSchema>;
export const productPlacementsSchema = z.array(productPlacementSchema).max(productPlacementLimit);
/** The product form arrives as multipart text, so the list may be sent as JSON text. */
export const productPlacementsFieldSchema = z.preprocess(value => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return value; }
}, productPlacementsSchema);
export const placementEditLimit = 100;
/** Adds or removes one place for many products. The main section and subcategory of a product never change. */
export const placementEditSchema = z.object({
  action: z.enum(['add', 'remove']), place: productPlacementSchema,
  ids: z.array(objectId).min(1).max(placementEditLimit).refine(ids => new Set(ids).size === ids.length),
}).strict();
export const placementEditResultSchema = subcategoryAssignResultSchema;

/** The suggested starting tree. The server holds it; a request to add it carries nothing. */
export const starterRunSchema = z.object({}).strict();
const starterCount = z.number().int().nonnegative();
const starterCountsSchema = z.object({ mainCategories: starterCount, placed: starterCount, created: starterCount, subcategories: starterCount }).strict();
export type StarterCounts = z.infer<typeof starterCountsSchema>;
const starterLines = z.array(z.string().max(300)).max(500);
export const starterPreviewSchema = z.object({
  available: z.boolean(), completed: starterCount, total: starterCount,
  /** Main categories still to be added. */
  groups: z.array(z.object({ name: z.string(), nameAr: z.string(), counts: starterCountsSchema, actions: starterLines, skipped: starterLines }).strict()).max(50),
}).strict();
export type StarterPreview = z.infer<typeof starterPreviewSchema>;
export const starterStepSchema = z.object({ complete: z.boolean(), completed: starterCount, total: starterCount, name: z.string().optional(), skipped: starterLines }).strict();
export type StarterStep = z.infer<typeof starterStepSchema>;

/** Refusals an administrator can act on. Only these codes pass through the website's admin gateway. */
export const taxonomyConflictMessages = {
  TAXONOMY_NAME_TAKEN: 'That name is already used at this level. Choose the existing one or enter a different name.',
  TAXONOMY_NOT_EMPTY: 'Move or remove what is inside it first, or hide it instead.',
  TAXONOMY_MAIN_HIDDEN: 'Its main category is hidden. Show the main category first, or move the section out of it.',
  TAXONOMY_CHANGED: 'The category list changed while you were editing. Reload and try again.',
  TAXONOMY_STARTER_UNAVAILABLE: 'The starter categories can no longer be added: they were already added, or main categories exist. Reload to see the current list.',
} as const;
export type TaxonomyConflictCode = keyof typeof taxonomyConflictMessages;
export const isTaxonomyConflict = (value: unknown): value is TaxonomyConflictCode => typeof value === 'string' && Object.hasOwn(taxonomyConflictMessages, value);
