import { categoryContent } from '../lib/catalog/category-content';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { objectId } from '../lib/catalog/model';
import { categoryFirstPage, getCategoryArtwork, resolveCategoryPlace } from '../lib/server/catalog';
import { categoryDescription } from '../lib/catalog/category-facts';
import { categoryTrail, localName, nodeHref } from '../lib/catalog/taxonomy';
import { getWebEnvironment } from '../lib/server/env';
import { getLocale } from '../lib/server/i18n';
import { CatalogList, type SearchParams } from './catalog-list';
import { MainBanner, SectionChips, SubcategoryChips } from './category-browser';
import { metadataFor } from '../lib/server/seo';
import { breadcrumbData } from '../lib/seo';
import { StructuredData } from './structured-data';
import { seoSummary } from '../lib/catalog/category-seo';
/** One address form for every level, each listing its products: a whole main category, a section or a subcategory. */
/** Bare-ID addresses are the old site's, and some name categories that no longer exist. Send those to the category list
 *  rather than a dead end; temporary, because a hidden category can come back. Everything else unknown stays a 404. */
async function missingCategory(slug: string, query: SearchParams, shared: boolean): Promise<never> {
  // A cached page has no query to keep and is only reached for known addresses: anything else is simply not found.
  if (shared || !objectId.test(slug) || !getWebEnvironment().STOREFRONT_REDIRECTS_VERIFIED) notFound();
  const kept = retainedQuery(query);
  redirect(`/categories${kept}`);
}
function retainedQuery(query: SearchParams) {
  const retained = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string') retained.append(key, value);
    else if (Array.isArray(value)) for (const item of value) retained.append(key, item);
  }
  return retained.size ? `?${retained}` : '';
}
/** Metadata for a category address. `shared` is the cached twin: shared reads, and a failed read fails the render. */
export async function categoryMetadata(slug: string, query: SearchParams, shared = false) {
  const place = await resolveCategoryPlace(slug, shared);
  if (!place) return missingCategory(slug, query, shared);
  const { main, section, subcategory } = place, node = subcategory ?? section ?? main!;
  const generated = subcategory
    ? `Explore ${subcategory.name} in ${section!.name} at Al Mina Pharmacy, Ras Al Khaimah, with UAE delivery. Compare current prices and pack sizes.`
    : categoryContent(node.name).description;
  // "Skin Care Products Online in UAE & Ras Al Khaimah". No "Buy" here: many categories are conditions ("Fever", "Toothache").
  // Staff-written copy replaces these defaults field by field; an empty field keeps the default.
  const filter = section ? { category: section._id, ...(subcategory ? { subcategory: subcategory._id } : {}) } : { mainCategory: main!._id };
  const products = await categoryFirstPage(filter, shared);
  // The brands it stocks make the default description specific to the page; prices stay out of the search snippet.
  const { title, description } = seoSummary(node.seo, { title: `${node.name} Products Online in UAE & Ras Al Khaimah`, description: categoryDescription(node.name, products ?? [], generated), h1: node.name });
  const metadata = metadataFor(title, description, nodeHref(node), query);
  // A category with nothing to show is kept out of the index; if the catalogue cannot answer, it keeps its normal indexing.
  return products !== null && products.length === 0 ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}
/** One category address's page, shared by the per-request route and its cacheable twin (`shared`: no query, shared reads, strict). */
export async function CategoryPage({ slug, query, shared = false }: { slug: string; query: SearchParams; shared?: boolean }) {
  const place = await resolveCategoryPlace(slug, shared);
  if (!place) return missingCategory(slug, query, shared);
  const { main, section, subcategory } = place, node = subcategory ?? section ?? main!;
  if (`/categories/${slug}` !== nodeHref(node) && getWebEnvironment().STOREFRONT_REDIRECTS_VERIFIED) {
    if (shared) notFound();
    permanentRedirect(`${nodeHref(node)}${retainedQuery(query)}`);
  }
  const locale = await getLocale();
  const index = { name: locale === 'ar' ? 'الفئات' : 'Categories', path: '/categories' };
  const trail = categoryTrail(place, locale);
  const copy = seoSummary(node.seo, { title: '', description: '', h1: node.name });
  const seo = { ...(node.seo?.h1?.trim() ? { h1: copy.h1 } : {}), body: copy.body };
  const data = <StructuredData data={breadcrumbData(getWebEnvironment().WEB_ORIGIN, [{ name: 'Home', path: '/' }, { name: 'Categories', path: '/categories' }, ...trail.map(step => ({ name: step.englishName, path: step.path }))])} />;
  if (!section) {
    // Everything in the main category, with its sections to narrow by.
    const photos = await (shared ? getCategoryArtwork(true) : getCategoryArtwork().catch(() => new Map<string, string>()));
    const title = localName(main!, locale);
    return <>{data}<CatalogList shared={shared} title={title} mainCategory={main!._id} sectionIds={main!.sections.map(item => item._id)} path={nodeHref(main!)} params={query} parents={[index]}
      description={locale === 'ar' ? `كل منتجات ${title} في صيدلية الميناء برأس الخيمة.` : `Everything in ${title} at Al Mina Pharmacy in Ras Al Khaimah.`}
      seo={seo} banner={<MainBanner main={main!} className="category-listing-banner" />} subnav={<SectionChips main={main!} photos={photos} locale={locale} />} /></>;
  }
  // Crawlable links up and across the hierarchy: the parent, then the neighbours at the same level.
  const link = (item: { _id: string; name: string; nameAr?: string | undefined }) => ({ name: localName(item, locale), href: nodeHref(item) });
  const neighbours = subcategory ? section.subcategories.filter(item => item._id !== subcategory._id && !item.empty) : (main?.sections ?? []).filter(item => item._id !== section._id && !item.empty);
  const parent = subcategory ? [link(section)] : main ? [link(main)] : [];
  const related = { heading: locale === 'ar' ? 'تصفح المزيد' : `More in ${localName(subcategory ? section : main ?? section, 'en')}`, links: [...parent, ...neighbours.slice(0, 8).map(link)] };
  // Without anything to offer, the listing keeps its ordinary row of category links.
  const offered = section.subcategories.some(item => !item.empty || item._id === subcategory?._id);
  const photos = offered ? await (shared ? getCategoryArtwork(true) : getCategoryArtwork().catch(() => new Map<string, string>())) : new Map<string, string>();
  return <>{data}<CatalogList shared={shared} title={localName(node, locale)} category={section._id} {...(subcategory ? { subcategory: subcategory._id } : { editorialName: section.name })}
    seo={seo} path={nodeHref(node)} params={query} parents={[index, ...trail.slice(0, -1)]}
    {...(related.links.length ? { related } : {})}
    {...(offered ? { subnav: <SubcategoryChips section={section} current={subcategory?._id} photos={photos} locale={locale} /> } : {})} /></>;
}
