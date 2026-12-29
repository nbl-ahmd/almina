import { StorefrontIntro } from './storefront-intro';
import { metadataFor } from '../lib/server/seo';
import type { Query } from '../lib/seo';
import { getCategories, getCategoryArtwork, getCategoryTree, getCategoryTreeStrict } from '../lib/server/catalog';
import { CategoryBrowser } from './category-browser';
import { getLocale } from '../lib/server/i18n';
import { CategoryGrid, Breadcrumb } from './storefront';
import { ChevronRightIcon } from './storefront-icons';
import { PharmacyHelp } from './pharmacy-contact';
import Link from './app-link';
import { CategoryIndex } from './category-index';
export function categoriesMetadata(query: Query = {}) { return metadataFor('Shop Pharmacy Categories Online', 'Browse skincare, baby care, vitamins, medical supplies and wellness categories at Al Mina Pharmacy, Ras Al Khaimah, with UAE delivery.', '/categories', query); }
/** The categories index, shared by the per-request route and its cacheable twin (which has no query string and fails the render
 *  on a failed read instead of caching an empty list: `strict`). */
export async function CategoriesPage({ query, strict = false }: { query: Query; strict?: boolean }) {
  const [categories,photos,tree]=await Promise.all([getCategories(),strict?getCategoryArtwork(true):getCategoryArtwork().catch(()=>new Map<string,string>()),strict?getCategoryTreeStrict():getCategoryTree()]);
  // The rail chooses a main category by id; anything unknown opens the first.
  const selected=tree.mains.find(main=>main._id===query.group)??tree.mains[0];
  const locale=await getLocale(), ar=locale==='ar';
  const text=(en:string,arabic:string)=>ar?arabic:en;
  const shortcuts=[
    {href:'/collections/skin-essentials',name:text('Skincare essentials','أساسيات العناية بالبشرة')},
    {href:'/collections/baby-care',name:text('Baby & family care','العناية بالطفل والعائلة')},
    {href:'/collections/daily-care',name:text('Everyday personal care','العناية الشخصية اليومية')},
    {href:'/collections/under-50',name:text('AED 50 & under','٥٠ درهماً وأقل')},
  ];
  // Once main categories exist the index browses them; until then it stays a flat list of categories.
  return <><Breadcrumb title={text('Categories','الفئات')} />
    {selected ? <CategoryBrowser tree={tree} selected={selected} photos={photos} locale={locale} /> : <>
    <StorefrontIntro title={text('Care for every routine','عناية لكل روتين')} description={text('Know what you need? Search above. Exploring? Start with a category below.','تعرف ما تحتاجه؟ استخدم البحث أعلاه. أو ابدأ بتصفح الفئات أدناه.')} />
    <section aria-labelledby="browse-categories-heading"><h2 id="browse-categories-heading" className="mb-4 text-xl font-semibold">{text('Shop by category','تسوق حسب الفئة')}</h2><CategoryGrid categories={categories} photos={photos} /></section>
    </>}
    <CategoryIndex tree={tree} locale={locale} />
    <section className="category-more" aria-labelledby="browse-collections-heading"><h2 id="browse-collections-heading" className="section-title">{text('A simpler place to start','بداية أسهل للتسوق')}</h2>
      <div className="category-shortcuts">{shortcuts.map(item=><Link key={item.href} href={item.href} className="category-shortcut"><span>{item.name}</span><ChevronRightIcon aria-hidden="true" /></Link>)}</div>
      <nav aria-label={text('More ways to shop','طرق أخرى للتسوق')}><Link className="qc-chip" href="/offers">{text('Current offers','العروض الحالية')}</Link><Link className="qc-chip" href="/brands">{text('Browse brands','تصفح العلامات التجارية')}</Link><Link className="qc-chip" href="/products">{text('View the full catalogue','عرض جميع المنتجات')}</Link></nav>
    </section>
    <PharmacyHelp locale={locale} title={text('Not sure where to start?','لست متأكداً من أين تبدأ؟')} body={text('Ask our pharmacy team for help finding a product.','اطلب المساعدة من فريق الصيدلية للعثور على منتج.')} />
  </>;
}
