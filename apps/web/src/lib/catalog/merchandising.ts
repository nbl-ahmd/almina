import { displayPrice, type Product } from "./model";

export const homeCollections = [
  {
    slug: "skin-essentials",
    title: "The skincare shelf",
    description:
      "Explore cleansers, moisturisers and daily skincare from our current range.",
    queries: ["cerave", "bioderma", "cetaphil"],
    theme: "skin",
  },
  {
    slug: "baby-care",
    title: "Care for their little world",
    description: "Discover baby care, feeding and everyday family essentials.",
    queries: ["baby", "avent", "chicco"],
    theme: "baby",
  },
  {
    slug: "daily-care",
    title: "Everyday personal care",
    description:
      "Browse body, hair and personal care products for your daily routine.",
    queries: ["sebamed", "johnson", "oral"],
    theme: "daily",
  },
  {
    slug: "under-50",
    title: "Little essentials, AED 50 & under",
    description:
      "Explore currently available essentials priced at AED 50 or less.",
    queries: ["sebamed", "johnson", "oral"],
    theme: "value",
  },
] as const;
export type HomeCollection = (typeof homeCollections)[number];
export function findCollection(slug: string) {
  return homeCollections.find((collection) => collection.slug === slug);
}
export const collectionHref = (collection: HomeCollection) =>
  `/collections/${collection.slug}`;
export function uniqueProducts(products: Product[]) {
  return [
    ...new Map(products.map((product) => [product._id, product])).values(),
  ];
}
/** New discoveries first; overlap must not erase a useful shopping collection. */
export function prioritizeShelf(products: Product[], earlier: Product[]) {
  const shown = new Set(earlier.map(product => product._id));
  return uniqueProducts([...products.filter(product => !shown.has(product._id)), ...products]);
}
export function collectionProducts(
  collection: HomeCollection,
  products: Product[],
) {
  return uniqueProducts(products).filter((product) => {
    if (product.disabled || product.category.disabled || product.stock <= 0)
      return false;
    const text = `${product.name} ${product.category.name}`;
    if (collection.theme === "value") return displayPrice(product) <= 50;
    if (collection.theme === "skin")
      return /skin|cerave|bioderma|cetaphil|cleanser|moistur/i.test(text);
    if (collection.theme === "baby")
      return /baby|avent|chicco|feeding|nappy|diaper/i.test(text);
    return /sebamed|johnson|oral|hair|shampoo|body|personal|tooth|deodorant/i.test(
      text,
    );
  });
}
const knownBrands = [
  "CeraVe",
  "Bioderma",
  "Cetaphil",
  "Sebamed",
  "Philips Avent",
  "Chicco",
  "Johnson",
];
/** The first eight in-stock brands, alphabetically: a short shelf for browsing, not a complete list. */
export function catalogueBrands(products: Product[]) {
  return [...brandProductCounts(products).keys()].sort((a, b) => a.localeCompare(b)).slice(0, 8);
}
/** Brands worth submitting for search: those with at least `minimum` in-stock products. Two is the point where a brand page offers
 *  a choice no single product page does; a one-product brand page would compete with that product's own page, which is indexed.
 *  Thinner brand pages stay reachable by link, and their links are still followed (noindex, follow). */
export function sitemapBrands(products: Product[], minimum = 2) {
  return [...brandProductCounts(products)].filter(([, count]) => count >= minimum).map(([name]) => name).sort((a, b) => a.localeCompare(b));
}
/** A brand page too thin to submit for search: the same rule the sitemap applies. */
export function isThinBrand(products: Product[], slug: string) {
  return !sitemapBrands(products).some((name) => brandSlug(name) === slug);
}
/** Whether any in-stock product carries this brand, thin or not: an assisted page must not shadow a real brand page. */
export function hasBrand(products: Product[], slug: string) {
  return [...brandProductCounts(products).keys()].some((name) => brandSlug(name) === slug);
}
function brandProductCounts(products: Product[]) {
  const counts = new Map<string, number>();
  for (const product of uniqueProducts(products).filter(
    (item) => item.stock > 0,
  )) {
    const brand =
      product.brand?.trim() ||
      product.familyBrand?.trim() ||
      knownBrands.find((name) =>
        product.name.toLowerCase().startsWith(name.toLowerCase()),
      );
    if (brand) counts.set(brand, (counts.get(brand) ?? 0) + 1);
  }
  return counts;
}
export function bannerDestination(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 2000 ||
    /[\\\s]/.test(value) ||
    [...value].some((character) => character.charCodeAt(0) < 32)
  )
    return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** URL name for a brand landing page: "Dolce & Gabbana" → "dolce-gabbana". Stable for the same brand text. */
export function brandSlug(name: string) {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
