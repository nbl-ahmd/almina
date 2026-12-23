import '../content-pages.css';
import Link from '../../../components/app-link';
import { growthPagePath } from '@almina/contracts';
import { getGrowthPages } from '../../../lib/server/growth';
import { getLocale } from '../../../lib/server/i18n';
import { StorefrontIntro } from '../../../components/storefront-intro';
import { ArrowRightIcon, SparklesIcon } from '../../../components/storefront-icons';
import { metadataFor } from '../../../lib/server/seo';
export async function generateMetadata() {
  const { items } = await getGrowthPages('guide');
  return { ...metadataFor('Care & buying guides', 'Practical product buying guides from Al Mina Pharmacy.', '/health-guides', {}), ...(!items.length ? { robots: { index: false, follow: true } } : {}) };
}
/** English readers are sent to /guides (next.config.ts), so this list is mostly seen in Arabic. */
export default async function GuidesPage() {
  const [{ items }, locale] = await Promise.all([getGrowthPages('guide'), getLocale()]), ar = locale === 'ar';
  return <div className="info-page">
    <StorefrontIntro title={ar ? 'إرشادات بسيطة لعنايتك اليومية' : 'A little guidance for everyday care'} description={ar ? 'أدلة شراء عملية مرتبطة بالمنتجات والاحتياجات التي تتسوقها.' : 'Practical buying guides, connected to the products and essentials you shop for.'} />
    {items.length ? <div className="info-grid">{items.map(page => <article key={page.slug} className="info-card">
      <h2 dir="auto"><Link href={growthPagePath(page)}>{page.title}</Link></h2><p dir="auto">{page.description}</p>
      <Link className="info-more" href={growthPagePath(page)}>{ar ? 'اقرأ الدليل' : 'Read guide'}<ArrowRightIcon className="rtl:-scale-x-100" aria-hidden="true" /></Link></article>)}</div>
      : <div className="cart-empty"><span className="cart-empty-icon"><SparklesIcon className="icon" aria-hidden="true" /></span><h2>{ar ? 'نُعدّ أدلتنا الآن.' : 'Our guides are being prepared.'}</h2>
        <p>{ar ? 'إلى ذلك الحين، يمكن للصيدلية مساعدتك في اختيار المنتج.' : 'Ask the pharmacy for help choosing a product in the meantime.'}</p>
        <div className="cart-empty-actions"><Link className="button" href="/contact">{ar ? 'تواصل مع الصيدلية' : 'Contact the pharmacy'}</Link><Link className="cart-empty-link" href="/categories">{ar ? 'تصفح الفئات' : 'Browse categories'}</Link></div></div>}
  </div>;
}
