import { categoryContent } from '../../../../lib/catalog/category-content';
import { notFound, permanentRedirect } from 'next/navigation';
import { getCategoryArtwork, getProducts, resolveCategoryPlace } from '../../../../lib/server/catalog';
import { categoryTrail, localName, nodeHref } from '../../../../lib/catalog/taxonomy';
import { getWebEnvironment } from '../../../../lib/server/env';
import { getLocale } from '../../../../lib/server/i18n';
import { CatalogList, type SearchParams } from '../../../../components/catalog-list';
import { MainBanner, SectionChips, SubcategoryChips } from '../../../../components/category-browser';
import { metadataFor } from '../../../../lib/server/seo';
import { breadcrumbData } from '../../../../lib/seo';
import { StructuredData } from '../../../../components/structured-data';
/** One address form for every level, each listing its products: a whole main category, a section or a subcategory. */
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };
export async function generateMetadata({ params, searchParams }: Props) {
  const place = await resolveCategoryPlace((await params).slug);
  if (!place) notFound();
  const { main, section, subcategory } = place, node = subcategory ?? section ?? main!;
  const description = subcategory
    ? `Explore ${subcategory.name} in ${section!.name} at Al Mina Pharmacy in Ras Al Khaimah. Compare current prices, pack sizes and availability.`
    : categoryContent(node.name).description;
  // "Skin Care Products in Ras Al Khaimah | Al Mina Pharmacy": the query people type, the place, then the brand (about 55 characters).
  const metadata = metadataFor(`${node.name} Products in Ras Al Khaimah`, description, nodeHref(node), await searchParams);
  const filter = section ? { category: section._id, ...(subcategory ? { subcategory: subcategory._id } : {}) } : { mainCategory: main!._id };
  return await hasNoProducts(filter) ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}
/** A category with nothing to show is a soft 404: keep it out of the index (and the sitemap) until products are listed.
 *  Reads the same first page the listing renders; if the catalogue cannot answer, the page keeps its normal indexing. */
async function hasNoProducts(filter: { category?: string; subcategory?: string; mainCategory?: string }) {
  const first = await getProducts({ ...filter, sort: 'relevance' }).catch(() => null);
  return first !== null && first.products.length === 0;
}
export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const place = await resolveCategoryPlace(slug);
  if (!place) notFound();
  const { main, section, subcategory } = place, node = subcategory ?? section ?? main!;
  const query = await searchParams;
  if (`/categories/${slug}` !== nodeHref(node) && getWebEnvironment().STOREFRONT_REDIRECTS_VERIFIED) {
    const retained = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string') retained.append(key, value);
      else if (Array.isArray(value)) for (const item of value) retained.append(key, item);
    }
    permanentRedirect(`${nodeHref(node)}${retained.size ? `?${retained}` : ''}`);
  }
  const locale = await getLocale();
  const index = { name: locale === 'ar' ? 'الفئات' : 'Categories', path: '/categories' };
  const trail = categoryTrail(place, locale);
  const data = <StructuredData data={breadcrumbData(getWebEnvironment().WEB_ORIGIN, [{ name: 'Home', path: '/' }, { name: 'Categories', path: '/categories' }, ...trail.map(step => ({ name: step.englishName, path: step.path }))])} />;
  if (!section) {
    // Everything in the main category, with its sections to narrow by.
    const photos = await getCategoryArtwork().catch(() => new Map<string, string>());
    const title = localName(main!, locale);
    return <>{data}<CatalogList title={title} mainCategory={main!._id} sectionIds={main!.sections.map(item => item._id)} path={nodeHref(main!)} params={query} parents={[index]}
      description={locale === 'ar' ? `كل منتجات ${title} في صيدلية الميناء برأس الخيمة.` : `Everything in ${title} at Al Mina Pharmacy in Ras Al Khaimah.`}
      banner={<MainBanner main={main!} className="category-listing-banner" />} subnav={<SectionChips main={main!} photos={photos} locale={locale} />} /></>;
  }
  // Without anything to offer, the listing keeps its ordinary row of category links.
  const offered = section.subcategories.some(item => !item.empty || item._id === subcategory?._id);
  const photos = offered ? await getCategoryArtwork().catch(() => new Map<string, string>()) : new Map<string, string>();
  return <>{data}<CatalogList title={localName(node, locale)} category={section._id} {...(subcategory ? { subcategory: subcategory._id } : { editorialName: section.name })}
    path={nodeHref(node)} params={query} parents={[index, ...trail.slice(0, -1)]}
    {...(offered ? { subnav: <SubcategoryChips section={section} current={subcategory?._id} photos={photos} locale={locale} /> } : {})} /></>;
}
