import { getGrowthPages, getAssistedItems } from '../../../../lib/server/growth';
import { growthPagePath } from '@almina/contracts';
import { homeCollections, collectionHref, sitemapBrands, brandSlug } from '../../../../lib/catalog/merchandising';
import { categoryHasNoProducts, getCategoryArtwork, getCategoryTree, getProducts } from '../../../../lib/server/catalog';
import { nodeHref } from '../../../../lib/catalog/taxonomy';
import { getCollectionProducts } from '../../../../lib/server/collections';
import { getWebEnvironment } from '../../../../lib/server/env';
import { sitemapPage, xmlResponse, unavailableSitemap } from '../../../../lib/server/sitemap';
import { policyPaths } from '../../../../lib/policies';
import { arabicLocalPaths, localPaths } from '../../../../lib/local-seo';
import { guideHubPath, guidePaths } from '../../../../lib/guides/paths';
import { guidesData } from '../../../../lib/guides/generated';
export const dynamic = 'force-dynamic';
/** The same rule that marks a category page noindex, so the sitemap never submits one. A few reads at a time. */
async function withProducts<T>(items: readonly T[], filter: (item: T) => Parameters<typeof categoryHasNoProducts>[0]) {
  const kept: T[] = [];
  for (let start = 0; start < items.length; start += 6) {
    const batch = items.slice(start, start + 6);
    const empty = await Promise.all(batch.map(item => categoryHasNoProducts(filter(item))));
    kept.push(...batch.filter((_, index) => !empty[index]));
  }
  return kept;
}
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; page: string }> }) {
  if (new URL(_request.url).search) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const { kind, page } = await params;
  if (!['static', 'products', 'categories'].includes(kind) || !/^(first|[A-Za-z0-9_-]{1,512})\.xml$/.test(page)) return new Response('Not found', { status: 404 });
  if (kind === 'static' && page !== 'first.xml') return new Response('Not found', { status: 404 });
  try {
    const env = getWebEnvironment();
    if (env.APP_ENV !== 'production') return xmlResponse('urlset', []);
    const staticKind = kind === 'static';
    const eligibleCollections = staticKind ? (await Promise.all(homeCollections.map(async collection => (await getCollectionProducts(collection)).length ? collectionHref(collection) : null))).filter((path): path is string => path !== null) : [];
    const editorial: string[] = [];
    if (staticKind) for (const locale of ['en', 'ar']) for (let offset = 0; offset <= 10000; offset += 50) {
      const growth = await getGrowthPages(undefined, locale, offset);
      editorial.push(...growth.items.map(growthPagePath));
      if (!growth.hasNext) break;
    }
    const hasGuides = editorial.some(path => path.includes('/health-guides/'));
    // Brand landing pages for brands with at least two in-stock products, read from the catalogue (bounded at 100 pages of 30).
    const brandPaths: string[] = [];
    if (staticKind) {
      const products = [];
      for (let catalogPage = 1; catalogPage <= 100; catalogPage++) {
        const result = await getProducts({ page: catalogPage }).catch(() => ({ products: [], hasNext: false }));
        products.push(...result.products);
        if (!result.hasNext) break;
      }
      brandPaths.push(...sitemapBrands(products).map(name => '/brands/' + brandSlug(name)).filter(path => path !== '/brands/'));
      // Items the pharmacist supplies by WhatsApp rank as their own page. One that shares a name with a thin real brand
      // is left out: that page is noindex, and a sitemap must never submit an excluded address.
      for (const item of await getAssistedItems()) {
        const slug = brandSlug(item.name);
        if (!slug) continue;
        // Decide the way the page itself does: it serves the assisted page only when a brand search finds no product of that brand.
        const found = (await getProducts({ q: item.name }).catch(() => ({ products: [] }))).products.some(product => brandSlug((product.brand || product.familyBrand || '').trim()) === slug);
        if (!found) brandPaths.push('/brands/' + slug);
      }
    }
    const staticPaths = ['/', '/products', '/categories', '/offers', '/about', '/contact', ...localPaths, ...arabicLocalPaths, '/brands',
      ...(hasGuides ? ['/health-guides'] : []), guideHubPath, ...guidePaths, policyPaths.returns, policyPaths.shipping, policyPaths.terms, policyPaths.privacy];
    let entries: { path: string; lastmod?: string | undefined }[];
    // The guides carry the date they were last edited; every other static address is listed without one, as before.
    const guideDates = new Map<string, string>([[guideHubPath, guidesData.hubUpdated], ...Object.entries(guidesData.pages).map(([slug, page]) => [`${guideHubPath}/${slug}`, page.updated] as [string, string])]);
    if (staticKind) entries = [...new Set([...staticPaths, ...editorial, ...eligibleCollections, ...brandPaths])].map(path => ({ path, lastmod: guideDates.get(path) }));
    else {
      const listed = (await sitemapPage(kind as 'products' | 'categories', page === 'first.xml' ? undefined : page.slice(0, -4))).entries;
      entries = kind === 'categories' ? await withProducts(listed, item => ({ category: item.id })) : listed;
    }
    // Main categories and subcategories join the first category page. A subcategory is listed once it has an in-stock product.
    if (kind === 'categories' && page === 'first.xml') {
      const [tree, stocked] = await Promise.all([getCategoryTree(), getCategoryArtwork().catch(() => new Map<string, string>())]);
      const mains = await withProducts(tree.mains, main => ({ mainCategory: main._id }));
      entries.push(...[...mains.map(nodeHref), ...[...tree.mains.flatMap(main => main.sections), ...tree.unplaced]
        .flatMap(section => section.subcategories.filter(item => stocked.has(item._id)).map(nodeHref))].map(path => ({ path })));
      // The page that links every category not yet placed in a main category; it only exists in this state.
      if (tree.mains.length && tree.unplaced.length) entries.push({ path: '/categories/more' });
    }
    return xmlResponse('urlset', entries.map(entry => ({ url: new URL(entry.path, env.WEB_ORIGIN).href, lastmod: entry.lastmod })));
  } catch { return unavailableSitemap(); }
}
