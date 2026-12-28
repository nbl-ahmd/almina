import { breakable } from './breakable';
import Link from './app-link';
import { ProductImage } from './product-image';
import { ChevronRightIcon } from './storefront-icons';
import { Art } from './storefront-art';
import { getWebEnvironment } from '../lib/server/env';
import { mainPicture, sectionPicture, subcategoryPicture, uploadedPicture, type CategoryPhotos } from '../lib/server/category-pictures';
import { localName, nodeHref, offeredSections, type CategoryTree, type MainNode, type SectionNode } from '../lib/catalog/taxonomy';
import type { Locale } from '../lib/i18n';

/** The round picture of a rail entry, tile or chip. Decorative: the name beside it is the accessible label. */
export function CategoryMedia({ src, className }: { src: string | null | undefined; className: string }) {
  return <span className={className} aria-hidden="true">{src
    ? <ProductImage src={src} cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME} alt="" width={96} height={96} sizes="96px" />
    : <Art name="care" size={52} />}</span>;
}
function Tile({ href, name, src }: { href: string; name: string; src: string | null | undefined }) {
  return <li><Link href={href} className="subcategory-tile"><CategoryMedia src={src} className="subcategory-media" /><span className="subcategory-label">{breakable(name)}</span></Link></li>;
}

/** The wide banner staff uploaded for a main category; decorative, because the name is always written as text too. */
export function MainBanner({ main, className }: { main: MainNode; className?: string }) {
  const banner = uploadedPicture(main.bannerImage);
  return banner ? <span className={className}><ProductImage src={banner} cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME} alt="" width={1600} height={400} sizes="(max-width:899px) 100vw, 960px" loading="eager" fetchPriority="high" /></span> : null;
}
/** Choosing a main category on the category page changes what is browsed; its heading leads to all its products. */
export const browseHref = (main: { _id: string }) => `/categories?group=${main._id}`;

/** Main category rail beside the chosen group: its banner, one card per section with subcategories, and one card of plain
 *  section tiles for the rest. `selected` is `null` for the sections that are not in a main category yet. */
export function CategoryBrowser({ tree, selected, photos, locale }: { tree: CategoryTree; selected: MainNode | null; photos: CategoryPhotos; locale: Locale }) {
  const text = (en: string, ar: string) => locale === 'ar' ? ar : en;
  const more = text('More', 'المزيد');
  const title = selected ? localName(selected, locale) : text('More categories', 'فئات أخرى');
  // Sections and subcategories appear once something in them is on sale.
  const sections = offeredSections(selected ? selected.sections : tree.unplaced);
  const detailed = sections.filter(section => section.subcategories.length);
  const plain = sections.filter(section => !section.subcategories.length);
  const pictured = Boolean(uploadedPicture(selected?.bannerImage));
  return <div className="category-browser">
    <nav className="category-rail" aria-label={text('Main categories', 'الفئات الرئيسية')}>
      <ul>
        {tree.mains.map(main => <li key={main._id}><Link href={browseHref(main)} className="category-rail-link" aria-current={selected?._id === main._id ? 'page' : undefined}>
          <CategoryMedia src={mainPicture(main, photos)} className="category-rail-media" />
          <span>{localName(main, locale)}</span>
        </Link></li>)}
        {tree.unplaced.length ? <li><Link href="/categories/more" className="category-rail-link" aria-current={selected ? undefined : 'page'}>
          <CategoryMedia src={null} className="category-rail-media" /><span>{more}</span>
        </Link></li> : null}
      </ul>
    </nav>
    <div className="category-panel">
      <header className={pictured ? 'category-banner category-banner-pictured' : 'category-banner'}>
        {selected ? <MainBanner main={selected} className="category-banner-art" /> : null}
        <div className="category-banner-text">
          <h1>{title}</h1>
          {selected ? <Link href={nodeHref(selected)} className="category-view-all" aria-label={text(`View all ${selected.name} products`, `عرض كل منتجات ${title}`)}>{text('View all products', 'عرض كل المنتجات')}<ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" /></Link> : null}
        </div>
      </header>
      {sections.length ? null : <p className="category-card category-none">{text('Products are being added here. Use “View all products” or search the shop.', 'تتم إضافة المنتجات هنا. استخدم «عرض كل المنتجات» أو ابحث في المتجر.')}</p>}
      {detailed.map(section => <section key={section._id} className="category-card" aria-labelledby={`section-${section._id}`}>
        <div className="category-card-head">
          <h2 id={`section-${section._id}`}>{localName(section, locale)}</h2>
          <Link href={nodeHref(section)} aria-label={text(`View all ${section.name}`, `عرض كل ${localName(section, locale)}`)}>{text('View all', 'عرض الكل')}<ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" /></Link>
        </div>
        <ul className="subcategory-grid">{section.subcategories.map(item => <Tile key={item._id} href={nodeHref(item)} name={localName(item, locale)} src={subcategoryPicture(item, photos)} />)}</ul>
      </section>)}
      {plain.length ? <section className="category-card" aria-label={detailed.length ? text(`More in ${title}`, `المزيد في ${title}`) : title}>
        {detailed.length ? <div className="category-card-head"><h2>{selected ? text(`More in ${selected.name}`, `المزيد في ${title}`) : title}</h2></div> : null}
        <ul className="subcategory-grid">{plain.map(section => <Tile key={section._id} href={nodeHref(section)} name={localName(section, locale)} src={sectionPicture(section, photos)} />)}</ul>
      </section> : null}
    </div>
  </div>;
}

/** The sections of a main category above its combined product list. */
export function SectionChips({ main, photos, locale }: { main: MainNode; photos: CategoryPhotos; locale: Locale }) {
  const offered = offeredSections(main.sections);
  if (!offered.length) return null;
  return <nav className="subcategory-chips" aria-label={locale === 'ar' ? `الأقسام في ${localName(main, locale)}` : `Sections in ${main.name}`}>
    <Link href={nodeHref(main)} className="subcategory-chip" aria-current="page"><CategoryMedia src={mainPicture(main, photos)} className="subcategory-media" /><span className="subcategory-label">{locale === 'ar' ? 'الكل' : 'All'}</span></Link>
    {offered.map(section => <Link key={section._id} href={nodeHref(section)} className="subcategory-chip">
      <CategoryMedia src={sectionPicture(section, photos)} className="subcategory-media" /><span className="subcategory-label">{breakable(localName(section, locale))}</span>
    </Link>)}
  </nav>;
}

/** Sibling subcategories above a product list: the whole section first, then each subcategory. */
export function SubcategoryChips({ section, current, photos, locale }: { section: SectionNode; current?: string | undefined; photos: CategoryPhotos; locale: Locale }) {
  const name = localName(section, locale);
  const offered = section.subcategories.filter(item => !item.empty || item._id === current);
  if (!offered.length) return null;
  return <nav className="subcategory-chips" aria-label={locale === 'ar' ? `الأقسام الفرعية في ${name}` : `Subcategories in ${section.name}`}>
    <Link href={nodeHref(section)} className="subcategory-chip" aria-current={current ? undefined : 'page'}><CategoryMedia src={sectionPicture(section, photos)} className="subcategory-media" /><span className="subcategory-label">{locale === 'ar' ? 'الكل' : 'All'}</span></Link>
    {offered.map(item => <Link key={item._id} href={nodeHref(item)} className="subcategory-chip" aria-current={current === item._id ? 'page' : undefined}>
      <CategoryMedia src={subcategoryPicture(item, photos)} className="subcategory-media" /><span className="subcategory-label">{breakable(localName(item, locale))}</span>
    </Link>)}
  </nav>;
}
