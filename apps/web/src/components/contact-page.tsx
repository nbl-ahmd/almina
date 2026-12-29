import { EnvelopeIcon, MapPinIcon, PhoneIcon, RiderIcon } from './storefront-icons';
import '../app/(storefront)/styles/content.css';
import Link from './app-link';
import { Breadcrumb } from './storefront';
import { StorefrontIntro } from './storefront-intro';
import { getLocale } from '../lib/server/i18n';
import { businessContact } from '../lib/policies';

/** Every way to reach the pharmacy, one row each. Call, message or email from the row itself. */
export async function ContactPage() {
  const ar = await getLocale() === 'ar';
  return <div className="info-page">
    <Breadcrumb title={ar ? 'اتصل بنا' : 'Contact us'} />
    <StorefrontIntro title={ar ? 'تحدث مع صيدليتك' : 'Let’s talk care.'} description={ar
      ? 'للاستفسار عن المنتجات أو التوصيل أو الطلبات، تواصل مع صيدلية الميناء القريبة منك في رأس الخيمة.'
      : 'For product, delivery or order enquiries, get in touch with your neighbourhood Al Mina Pharmacy in Ras Al Khaimah.'} />
    <div className="info-grid">
      <section className="info-card" aria-labelledby="contact-ways">
        <h2 id="contact-ways">{ar ? 'اتصل أو راسلنا' : 'Call or email'}</h2>
        <address className="contact-ways">
          <a className="contact-way" href={`tel:${businessContact.telephone}`}><PhoneIcon className="qc-row-icon" aria-hidden="true" /><span><small>{ar ? 'الهاتف' : 'Phone'}</small><strong dir="ltr">+971 50 482 5007</strong></span></a>
          <a className="contact-way" href={`mailto:${businessContact.email}`}><EnvelopeIcon className="qc-row-icon" aria-hidden="true" /><span><small>{ar ? 'البريد الإلكتروني' : 'Email'}</small><strong dir="ltr">{businessContact.email}</strong></span></a>
          <Link className="contact-way" href={ar ? '/ar/ras-al-khaimah' : '/ras-al-khaimah'}><MapPinIcon className="qc-row-icon" aria-hidden="true" /><span><small>{ar ? 'رأس الخيمة، الإمارات العربية المتحدة' : 'Ras Al Khaimah, United Arab Emirates'}</small><strong>{ar ? 'الفروع والاتجاهات' : 'Branches and directions'}</strong></span></Link>
        </address>
        <p className="info-note">{ar ? 'يرجى عدم إرسال سجلات طبية أو بيانات دفع بالبريد الإلكتروني.' : 'Please do not include medical records or payment details in an email.'}</p>
      </section>
      <section id="delivery" className="info-card" aria-labelledby="contact-delivery">
        <RiderIcon className="info-card-icon qc-row-icon-directional" aria-hidden="true" />
        <h2 id="contact-delivery">{ar ? 'استفسارات التوصيل' : 'Delivery enquiries'}</h2>
        <p>{ar ? 'تواصل مع الصيدلية للتحقق من التوصيل إلى منطقتك. وتؤكد صفحة إتمام الطلب رسوم التوصيل والإجمالي النهائي بالدرهم قبل تقديم الطلب.' : 'Contact the pharmacy to check delivery to your area. Checkout confirms the delivery charge and final AED total before you place an order.'}</p>
        <p>{ar ? 'قد لا يتاح الطلب أثناء إغلاق المتجر.' : 'Ordering may be unavailable while the store is closed.'}</p>
        <div className="info-actions"><Link className="button button-secondary" href="/shipping">{ar ? 'رسوم التوصيل ومدته' : 'Delivery charges and times'}</Link><Link className="button button-secondary" href="/cart">{ar ? 'راجع سلتك' : 'Review your cart'}</Link></div>
      </section>
    </div>
  </div>;
}
