import '../app/(storefront)/styles/content.css';
import Link from './app-link';
import { knownGrowthBrands } from './growth-landing';
import { StorefrontIntro } from './storefront-intro';
import { ProductPhoto } from './product-card';
import { metadataFor } from '../lib/server/seo';
import Image from 'next/image';
import { campaignImageUrl } from '@almina/contracts';
import { getAllBrandPages, getCatalogueBrands, getCatalogueBrandsStrict } from '../lib/server/growth';
import { getWebEnvironment } from '../lib/server/env';
import { collectionData } from '../lib/seo';
import { StructuredData } from './structured-data';
import { getProducts, productImage } from '../lib/server/catalog';
import { getLocale } from '../lib/server/i18n';
import { brandSlug, catalogueBrands } from '../lib/catalog/merchandising';
import { ChevronRightIcon } from './storefront-icons';
import type { Product } from '../lib/catalog/model';

export function brandsMetadata(){return metadataFor('Shop Pharmacy & Skincare Brands','Explore skincare, baby care and personal care brands such as CeraVe, available online from Al Mina Pharmacy in Ras Al Khaimah.','/brands',{});}

const brandOf = (product: Product) => (product.brand || product.familyBrand || '').trim().toLowerCase();

/** The brands index, shared by the per-request route and its cacheable twin. `strict` (the twin) lets a failed read fail the render, so a
 *  cached copy is never an empty or partial list; the route keeps its fallbacks. */
export async function BrandsPage({ strict = false }: { strict?: boolean } = {}){
  const locale = await getLocale(), ar = locale === 'ar';
  const [catalogue, brandPages, allBrands] = await Promise.all([
    strict ? getProducts({}).then(result => result.products) : getProducts({}).then(result => result.products).catch(() => [] as Product[]),
    getAllBrandPages(locale, strict),
    strict ? getCatalogueBrandsStrict() : getCatalogueBrands(),
  ]);
  // One brand list answers which built-in names are stocked; searching for each one is only the fallback when it is unavailable.
  const stocked = allBrands ? new Set(allBrands.map(brandSlug)) : null;
  const curated = await Promise.all(Object.entries(knownGrowthBrands).map(async ([slug, name]) => ({ slug, name,
    available: stocked ? stocked.has(brandSlug(name)) : (await getProducts({ q: name, sharedSearch: true }).catch(() => ({ products: [] }))).products.length > 0 })));
  // Logos staff uploaded on brand pages (approved hosts only).
  const cloudName = getWebEnvironment().CLOUDINARY_CLOUD_NAME;
  const logos = new Map(brandPages.flatMap(page => { const logo = campaignImageUrl(page.image, cloudName); return logo ? [[page.slug, logo] as const] : []; }));
  // Brand pages: the ones staff published (with or without products yet), then built-in names that have products.
  const staffPages = brandPages.map(page => ({ slug: page.slug, name: page.title.replace(/ at Al Mina Pharmacy$/, '') }));
  const staffSlugs = new Set(staffPages.map(item => item.slug));
  const pages = [...staffPages, ...curated.filter(item => item.available && !staffSlugs.has(item.slug))].sort((a, b) => a.name.localeCompare(b.name));
  const listed = new Set(pages.flatMap(item => [item.slug, brandSlug(item.name)]));
  // Every other brand shoppers can buy; if that list is unavailable, the brands on the first catalogue page.
  const inStock = (allBrands ?? catalogueBrands(catalogue)).filter(name => brandSlug(name) && !listed.has(brandSlug(name))).map(name => ({
    name, product: catalogue.find(product => brandOf(product) === name.toLowerCase() && productImage(product) !== '/product-placeholder.svg'),
  }));
  // A long list gets letter headings and a row of letters to jump by. Plain anchors: no client code.
  const letterOf = (name: string) => { const first = name.trim().normalize('NFD').charAt(0).toUpperCase(); return /[A-Z]/.test(first) ? first : '#'; };
  const groups = new Map<string, typeof inStock>();
  for (const item of [...inStock].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))) groups.set(letterOf(item.name), [...(groups.get(letterOf(item.name)) ?? []), item]);
  const letters = [...groups.keys()].sort((a, b) => a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b));
  const letterId = (letter: string) => `brands-${letter === '#' ? '0-9' : letter.toLowerCase()}`;
  const origin = getWebEnvironment().WEB_ORIGIN;
  return <>
    <StructuredData data={collectionData(origin, { name: 'Shop pharmacy brands', description: 'Brands currently available at Al Mina Pharmacy in Ras Al Khaimah.', path: '/brands' }, [...pages.map(item => ({ name: item.name, href: '/brands/' + item.slug })), ...inStock.map(item => ({ name: item.name, href: '/brands/' + brandSlug(item.name) }))])} />
    <StorefrontIntro title={ar ? 'علامات تجارية تعرفها' : 'Find your familiar brands'} description={ar ? 'تصفح العلامات التجارية المتوفرة في الميناء وقارن المنتجات والأحجام والأسعار.' : 'Explore the brands currently available at Al Mina. Compare products, pack sizes and prices.'} />
    {pages.length ? <section aria-labelledby="brand-pages-heading" className="brand-index mb-8">
      <h2 id="brand-pages-heading" className="section-title mb-3">{ar ? 'صفحات العلامات التجارية' : 'Brand pages'}</h2>
      <div className="brand-grid">{pages.map(item => <Link key={item.slug} href={'/brands/' + item.slug} className="brand-tile"><span className="brand-tile-mark brand-tile-photo" aria-hidden="true">{logos.get(item.slug) ? <Image src={logos.get(item.slug)!} alt="" width={96} height={96} sizes="48px" /> : item.name.slice(0, 1).toUpperCase()}</span><span className="brand-tile-name">{item.name}</span><ChevronRightIcon className="size-4 rtl:-scale-x-100" aria-hidden="true" /></Link>)}</div>
    </section> : null}
    {inStock.length ? <section aria-labelledby="brands-in-stock-heading" className="brand-index">
      <h2 id="brands-in-stock-heading" className="section-title mb-3">{ar ? 'كل العلامات التجارية' : 'More brands'}</h2>
      {letters.length > 3 ? <nav className="brand-letters" aria-label={ar ? 'الانتقال إلى حرف' : 'Jump to a letter'}>{letters.map(letter => <a key={letter} href={`#${letterId(letter)}`}>{letter === '#' ? '0–9' : letter}</a>)}</nav> : null}
      {letters.map(letter => <section key={letter} className="brand-letter" aria-labelledby={letterId(letter)}>
        <h3 id={letterId(letter)} dir="ltr">{letter === '#' ? '0–9' : letter}</h3>
        <div className="brand-grid">{groups.get(letter)!.map(item => <Link key={item.name} href={`/brands/${brandSlug(item.name)}`} className="brand-tile">
        <span className="brand-tile-mark brand-tile-photo" aria-hidden="true">{logos.get(brandSlug(item.name)) ? <Image src={logos.get(brandSlug(item.name))!} alt="" width={96} height={96} sizes="48px" /> : item.product ? <ProductPhoto product={item.product} /> : item.name.slice(0, 1).toUpperCase()}</span>
        <span className="brand-tile-name">{item.name}</span><ChevronRightIcon className="size-4 rtl:-scale-x-100" aria-hidden="true" />
      </Link>)}</div></section>)}
    </section> : null}
    {!pages.length && !inStock.length ? <section className="empty-state" aria-labelledby="brands-empty-heading">
      <h2 id="brands-empty-heading" className="section-title">{ar ? 'لا توجد علامات تجارية للعرض الآن' : 'No brands to show right now'}</h2>
      <p className="section-description mx-auto">{ar ? 'ابحث باسم العلامة التجارية أعلاه، أو تصفح الفئات.' : 'Search for a brand by name above, or browse by category.'}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3"><Link className="button" href="/categories">{ar ? 'تصفح الفئات' : 'Browse categories'}</Link><Link className="button button-secondary" href="/products">{ar ? 'كل المنتجات' : 'All products'}</Link></div>
    </section> : null}
  </>;
}
