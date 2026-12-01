import 'server-only';
import { getCategoryArtwork, getTaxonomy } from './catalog';
import { mainPicture, sectionPicture, subcategoryPicture } from './category-pictures';
import { buildCategoryTree, localName, nodeHref, offeredSections } from '../catalog/taxonomy';
import type { CategoryMenuData } from '../catalog/category-menu';

/** Everything the desktop menu shows, in the shopper's language. A failed hierarchy read throws, so an empty menu is
 *  never cached in its place. */
export async function categoryMenu(locale: 'en' | 'ar'): Promise<CategoryMenuData> {
  const [taxonomy, photos] = await Promise.all([getTaxonomy(), getCategoryArtwork().catch(() => new Map<string, string>())]);
  const entry = (node: { _id: string; name: string; nameAr?: string | undefined }, picture: string | null | undefined) =>
    ({ id: node._id, name: localName(node, locale), href: nodeHref(node), ...(picture ? { picture } : {}) });
  return { mains: buildCategoryTree(taxonomy).mains.map(main => ({ ...entry(main, mainPicture(main, photos)),
    sections: offeredSections(main.sections).map(section => ({ ...entry(section, sectionPicture(section, photos)),
      subcategories: section.subcategories.map(item => entry(item, subcategoryPicture(item, photos))) })) })) };
}
