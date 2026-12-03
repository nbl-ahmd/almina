import { mainCategorySchema, subcategorySchema, taxonomySectionSchema, type MainCategory, type Subcategory, type Taxonomy, type TaxonomySection } from '@almina/contracts';
import { categoryPath, type Category } from './model';
import type { Locale } from '../i18n';

/** The storefront's view of main category › section › subcategory. Pure functions; the data comes from `getTaxonomy`. */
export type { MainCategory, Subcategory, Taxonomy, TaxonomySection };
export const emptyTaxonomy: Taxonomy = { mainCategories: [], sections: [], subcategories: [] };

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
function list<T extends { disabled?: boolean | undefined }>(value: unknown, schema: Schema<T>): T[] {
  return Array.isArray(value) ? value.flatMap(item => { const parsed = schema.safeParse(item); return parsed.success && parsed.data.disabled !== true ? [parsed.data] : []; }) : [];
}
/** Only visible, well-formed records. One bad record is skipped; it never hides the rest. */
export function readTaxonomyData(value: unknown): Taxonomy {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return { mainCategories: list<MainCategory>(raw.mainCategories, mainCategorySchema), sections: list<TaxonomySection>(raw.sections, taxonomySectionSchema),
    subcategories: list<Subcategory>(raw.subcategories, subcategorySchema) };
}

export type SectionNode = TaxonomySection & { subcategories: Subcategory[] };
/** What menus under a main category offer: sections and subcategories with something on sale. Their addresses all keep
 *  working while they are empty. */
export const offeredSections = (sections: SectionNode[]): SectionNode[] => sections
  .map(section => ({ ...section, subcategories: section.subcategories.filter(item => !item.empty) }))
  .filter(section => !section.empty || section.subcategories.length);
/** Once main categories exist, category lists elsewhere in the shop also leave out sections with nothing on sale. */
export function offeredCategories<T extends { _id: string }>(tree: CategoryTree, categories: T[]): T[] {
  if (!tree.mains.length) return categories;
  const empty = new Set([...tree.mains.flatMap(main => main.sections), ...tree.unplaced].filter(section => section.empty).map(section => section._id));
  return categories.filter(category => !empty.has(category._id));
}
export type MainNode = MainCategory & { sections: SectionNode[] };
export type CategoryTree = { mains: MainNode[]; unplaced: SectionNode[] };
/** The API already sorts each level; grouping keeps that order. A main category with no visible section is not offered. */
export function buildCategoryTree(taxonomy: Taxonomy): CategoryTree {
  const sections: SectionNode[] = taxonomy.sections.map(section => ({ ...section, subcategories: taxonomy.subcategories.filter(item => item.category === section._id) }));
  const mains = taxonomy.mainCategories.map(main => ({ ...main, sections: sections.filter(section => section.mainCategory === main._id) })).filter(main => main.sections.length);
  const placed = new Set(mains.flatMap(main => main.sections.map(section => section._id)));
  return { mains, unplaced: sections.filter(section => !placed.has(section._id)) };
}

export type CategoryPlace = { main: MainNode | null; section: SectionNode | null; subcategory: Subcategory | null };
export function findInTree(tree: CategoryTree, id: string): CategoryPlace | null {
  const main = tree.mains.find(item => item._id === id);
  if (main) return { main, section: null, subcategory: null };
  for (const parent of [...tree.mains, null]) {
    for (const section of parent ? parent.sections : tree.unplaced) {
      if (section._id === id) return { main: parent, section, subcategory: null };
      const subcategory = section.subcategories.find(item => item._id === id);
      if (subcategory) return { main: parent, section, subcategory };
    }
  }
  return null;
}

/** Arabic shoppers see the Arabic name when staff have entered one, otherwise the English name. Addresses always use English. */
export const localName = (item: { name: string; nameAr?: string | undefined }, locale: Locale) => (locale === 'ar' && item.nameAr?.trim()) || item.name;
/** All three levels share the category address, so existing links and redirects keep one rule. */
export const nodeHref = (node: { _id: string; name: string }) => categoryPath(node.name, node._id);

/** Where a product sits. Its subcategory counts only when it is visible and belongs to the product's own section. */
export function productPlace(tree: CategoryTree, product: { category: Category; subcategory?: string | undefined }): CategoryPlace {
  const placed = product.subcategory ? findInTree(tree, product.subcategory) : null;
  if (placed?.subcategory && placed.section?._id === product.category._id) return placed;
  const place = findInTree(tree, product.category._id);
  return { main: place?.main ?? null, section: { ...(place?.section ?? { subcategories: [] }), ...product.category }, subcategory: null };
}
/** Breadcrumb steps from the category index to the given place. */
export function categoryTrail(place: CategoryPlace, locale: Locale) {
  return [place.main, place.section, place.subcategory].flatMap(node => node ? [{ name: localName(node, locale), englishName: node.name, path: nodeHref(node) }] : []);
}

export type PlaceChip = { id: string; label: string; href: string };
/** The places a product card names: its own place first, then each extra place, by the most precise level that is visible.
 *  A place that is hidden or archived is not in the tree and is left out; two places never name the same node twice. */
export function productPlaceChips(tree: CategoryTree, product: { category: Category; subcategory?: string | undefined; placements?: { category: string; subcategory?: string | undefined }[] | undefined }, locale: Locale): PlaceChip[] {
  const chips: PlaceChip[] = [], seen = new Set<string>();
  const add = (node: { _id: string; name: string; nameAr?: string | undefined } | null | undefined) => {
    if (!node || seen.has(node._id)) return;
    seen.add(node._id);
    chips.push({ id: node._id, label: localName(node, locale), href: nodeHref(node) });
  };
  const main = productPlace(tree, product);
  add(main.subcategory ?? main.section);
  for (const place of product.placements ?? []) {
    const found = place.subcategory ? findInTree(tree, place.subcategory) : null;
    // A subcategory counts only under the section named next to it.
    add(found?.subcategory && found.section?._id === place.category ? found.subcategory : findInTree(tree, place.category)?.section);
  }
  return chips;
}
