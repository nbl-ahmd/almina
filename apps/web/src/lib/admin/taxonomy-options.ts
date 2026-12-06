import type { MainCategory, Subcategory, Taxonomy, TaxonomySection } from '@almina/contracts';

/** How the admin lists the hierarchy and encodes a product's single "most precise category" choice. Pure functions. */
export type AdminSection = TaxonomySection & { subcategories: Subcategory[] };
export type AdminGroup = { main: MainCategory | null; sections: AdminSection[] };

export function readAdminTaxonomy(value: unknown): Taxonomy | null {
  const raw = value && typeof value === 'object' ? value as Partial<Taxonomy> : null;
  return raw && Array.isArray(raw.mainCategories) && Array.isArray(raw.sections) && Array.isArray(raw.subcategories) ? raw as Taxonomy : null;
}
/** Every main category in order, then the sections in none. The API already sorts each level. */
export function adminGroups(taxonomy: Taxonomy): AdminGroup[] {
  const sections: AdminSection[] = taxonomy.sections.map(section => ({ ...section, subcategories: taxonomy.subcategories.filter(item => item.category === section._id) }));
  const mains = new Set(taxonomy.mainCategories.map(main => main._id));
  return [
    ...taxonomy.mainCategories.map(main => ({ main, sections: sections.filter(section => section.mainCategory === main._id) })),
    { main: null, sections: sections.filter(section => !section.mainCategory || !mains.has(section.mainCategory)) },
  ];
}
export const placementValue = (category: string, subcategory?: string) => category && subcategory ? `${category}:${subcategory}` : category;
export function parsePlacement(value: string) {
  const [category = '', subcategory = ''] = value.split(':');
  return { category, subcategory };
}
const marked = (name: string, hidden: boolean | undefined) => hidden ? `${name} (hidden)` : name;
/** One flat, searchable list of every place a product can go, written as full paths. A main category holds no products. */
export function placementOptions(taxonomy: Taxonomy) {
  return adminGroups(taxonomy).flatMap(({ main, sections }) => sections.flatMap(section => {
    const path = [...(main ? [marked(main.name, main.disabled)] : []), marked(section.name, section.disabled)].join(' › ');
    return [
      { value: section._id, label: section.subcategories.length ? `${path} (no subcategory)` : path },
      ...section.subcategories.map(item => ({ value: placementValue(section._id, item._id), label: `${path} › ${marked(item.name, item.disabled)}` })),
    ];
  }));
}
/** The picker value for a saved product. A subcategory that no longer belongs to the section is left out. */
export function savedPlacement(taxonomy: Taxonomy, category: string, subcategory: string | undefined) {
  return placementValue(category, taxonomy.subcategories.some(item => item._id === subcategory && item.category === category) ? subcategory : undefined);
}
