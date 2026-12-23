import { z } from 'zod';
import { productContentFields, familyProfile, productFamilyFields, variantLabel, productBusinessIdPattern } from '@almina/contracts';

export const objectId = /^[a-f0-9]{24}$/i;
export const publicId = productBusinessIdPattern;
const categorySchema = z.object({ _id: z.string().regex(objectId), name: z.string().min(1),
  image: z.string().optional(), cloudinaryImages: z.array(z.string()).optional(), disabled: z.boolean().optional(),
  // Added with the category hierarchy. A malformed value is ignored so the category still shows.
  nameAr: z.string().optional().catch(undefined), mainCategory: z.string().regex(objectId).optional().catch(undefined), position: z.number().optional().catch(undefined) });
const productSchema = z.object({ ...productFamilyFields, ...productContentFields, familyOptionCount:z.number().int().min(1).max(60).optional(),familyPriceVaries:z.boolean().optional(), _id: z.string().regex(objectId), product_id: z.string().regex(publicId),
  name: z.string().min(1), category: categorySchema, subcategory: z.string().regex(objectId).optional().catch(undefined),
  // Extra places the product is listed in (ids only); a malformed list is ignored.
  placements: z.array(z.object({ category: z.string().regex(objectId), subcategory: z.string().regex(objectId).optional().catch(undefined) })).max(10).optional().catch(undefined), price: z.number().finite().nonnegative(),
  salePrice: z.number().finite().nonnegative().optional(), stock: z.number().int().nonnegative(),
  disabled: z.boolean().optional(), sale: z.boolean().optional(), featured: z.boolean().optional(),
  image: z.string().optional(), images: z.array(z.string()).optional(),
  cloudinaryImages: z.array(z.string()).max(8).optional(),
  description: z.string().optional(), saleBadge: z.string().optional() });
export type Category = z.infer<typeof categorySchema>;
export type Product = z.infer<typeof productSchema>;
/** Imported names were title-cased, which also capitalised the units ("30Ml", "610Mg"). Only that exact mistake, straight after a number,
 *  is corrected, and only for display: the stored name, the address and past orders keep what they have. */
export const displayName = (name: string) => name.replace(/(\d\s?)(Ml|Mg|Mcg|Kg|Mm|Cm)(?![a-z])/g, (_match, amount: string, unit: string) => amount + unit.toLowerCase());
const familyKeys = Object.keys(productFamilyFields);
export function readCategory(value: unknown): Category | null {
  const result = categorySchema.safeParse(value);
  return result.success && result.data.disabled !== true ? result.data : null;
}
export function readProduct(value: unknown): Product | null {
  const raw = value && typeof value === 'object' ? value as Record<string,unknown> : {};
  // Family fields are replaced by their validated profile. Most products have none, so skip the copy and second parse.
  const hasFamily = familyKeys.some(key => key in raw);
  const input = hasFamily ? { ...Object.fromEntries(Object.entries(raw).filter(([key])=>!(key in productFamilyFields))), ...(familyProfile(raw)??{}) } : raw;
  const result = productSchema.safeParse(input);
  return result.success && result.data.disabled !== true && result.data.category.disabled !== true ? { ...result.data, name: displayName(result.data.name) } : null;
}
function nameSlug(name: string) {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'item';
}
// The existing identifier is the identity; the readable prefix may change without breaking links.
export const productSlug = (product: Product) => `${nameSlug(product.name)}--${product.product_id}`;
export const categorySlug = (category: Category) => `${nameSlug(category.name)}--${category._id}`;
export function slugIdentity(slug: string): string | null {
  // Generated readable prefixes cannot contain "--"; reviewed IDs can.
  const separator = slug.indexOf('--');
  const identity = separator >= 0 ? slug.slice(separator + 2) : '';
  return identity && publicId.test(identity) ? identity : null;
}
export const productHref = (product: Product) => `/products/${productSlug(product)}`;
export const categoryHref = (category: Category) => `/categories/${categorySlug(category)}`;
export const productPath = (name: string, id: string) => `/products/${nameSlug(name)}--${id}`;
export const categoryPath = (name: string, id: string) => `/categories/${nameSlug(name)}--${id}`;
export { money } from './money';
// Match the server's active-sale rule, including a valid zero-price sale.
// Presentation remains a catalog value, not an authoritative checkout quote.
export const displayPrice = (product: Product) => product.sale === true && product.salePrice !== undefined ? product.salePrice : product.price;
export const cartLineSchema = z.object({ id: z.string().regex(objectId), quantity: z.number().int().min(1).max(999) });
export const cartSchema = z.array(cartLineSchema).max(100).refine(lines => new Set(lines.map(line => line.id)).size === lines.length);
export type CartLine = z.infer<typeof cartLineSchema>;
export { decodeStoredCart } from '../browser-validation';

export const productOptionLabel = (product: Product) => variantLabel(product);

const comparable = (text: string) => displayName(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** True when `text` says nothing the product's name has not already said ("30ml" under "… Booster Shot 30ml"). */
export function repeatsName(name: string, text: string) { const said = comparable(text); return !said || new RegExp(`(?<!\\d)${said}`, 'u').test(comparable(name)); }

/** Separate a literal terminal pack size while keeping strengths such as 500mg / 5 ml intact. */
export function literalPackFromName(name: string) {
  const size = /[ (]+([0-9]+(?:[.,][0-9]+)?\s*(?:ml|kg|g|litres?|liters?))\)?$/i.exec(name);
  if (!size?.[1]) return null;
  const prefix = name.slice(0, size.index).trimEnd();
  return prefix && !/(?:\/|\bper)$/i.test(prefix) ? { label: size[1], prefix } : null;
}
