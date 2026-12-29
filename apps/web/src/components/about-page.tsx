import '../app/(storefront)/styles/content.css';
import Link from './app-link';
import { Breadcrumb } from './storefront';
import { StorefrontIntro } from './storefront-intro';
import { BuildingStorefrontIcon, MagnifyingGlassIcon, PhoneIcon } from './storefront-icons';
import { getLocale } from '../lib/server/i18n';

/** The /about page body, shared by the per-request route and its cacheable twin. */
export async function AboutPage() {
  const ar = await getLocale() === 'ar';
  return <div className="info-page">
    <Breadcrumb title={ar ? 'من نحن' : 'About us'} />
    <StorefrontIntro title={ar ? 'عناية أكثر بيومك.' : 'A little more care for your everyday.'} description={ar
      ? 'الصحة والعناية بالبشرة والاحتياجات اليومية من صيدلية الميناء في رأس الخيمة، الإمارات العربية المتحدة.'
      : 'Health, skincare and everyday essentials from Al Mina Pharmacy in Ras Al Khaimah, United Arab Emirates.'} />
    <div className="info-grid">
      <section className="info-card"><MagnifyingGlassIcon className="info-card-icon" aria-hidden="true" /><h2>{ar ? 'اعثر على ما تحتاجه' : 'Find what you need'}</h2>
        <p>{ar ? 'ابحث باسم المنتج أو تصفح الفئات. تعرض صفحات المنتجات السعر الحالي بالدرهم والمخزون المتاح.' : 'Search by product name or browse our categories. Product pages show the current catalog price in AED and available stock.'}</p>
        <div className="info-actions"><Link className="button" href="/products">{ar ? 'تصفح المنتجات' : 'Browse products'}</Link></div></section>
      <section className="info-card"><PhoneIcon className="info-card-icon" aria-hidden="true" /><h2>{ar ? 'مساعدة في طلبك' : 'Help with your order'}</h2>
        <p>{ar ? 'تواصل مع الصيدلية للاستفسار عن المنتجات أو الطلبات. ويُعاد التحقق من التوفر ورسوم التوصيل عند مراجعة طلبك.' : 'Contact the pharmacy for product or order enquiries. Availability and delivery charges are checked again when you review your order.'}</p>
        <div className="info-actions"><Link className="button button-secondary" href="/contact">{ar ? 'تواصل مع الصيدلية' : 'Contact the pharmacy'}</Link></div></section>
      <section className="info-card"><BuildingStorefrontIcon className="info-card-icon" aria-hidden="true" /><h2>{ar ? 'أربعة فروع في رأس الخيمة' : 'Four branches in Ras Al Khaimah'}</h2>
        <p>{ar ? 'اعرف عنوان كل فرع ورقم هاتفه والاتجاهات إليه.' : 'See each branch’s address, phone number and directions.'}</p>
        <div className="info-actions"><Link className="button button-secondary" href={ar ? '/ar/ras-al-khaimah' : '/ras-al-khaimah'}>{ar ? 'عرض الفروع' : 'See the branches'}</Link></div></section>
    </div>
  </div>;
}
