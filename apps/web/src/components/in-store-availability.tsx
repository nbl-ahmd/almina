import { BuildingStorefrontIcon, ChevronRightIcon } from './storefront-icons';
import { branchMapsUrl, localBranches } from '../lib/local-seo';

/** The shop Google receives in-store stock for (`GOOGLE_MERCHANT_STORE_CODE`, the Business Profile "Al Mina Pharmacy", Al Jazeera Al Hamra).
 *  The page must name the same shop and show the same stock state, or Google's in-store check fails. */
const shop = localBranches[0]!;

/** Google's "product page with in-store availability": the shop's name and stock for this product are visible without any step,
 *  and the full address, phone and map open on one tap. Shown only for products the shop sends to Google. */
export function InStoreAvailability({ stock, locale }: { stock: number; locale: 'en' | 'ar' }) {
  const ar = locale === 'ar', available = stock > 0;
  const name = ar ? 'صيدلية الميناء' : 'Al Mina Pharmacy', area = ar ? shop.ar.area : shop.area;
  return <details className="pdp-store" data-in-store={available ? 'in-stock' : 'out-of-stock'}>
    <summary>
      <BuildingStorefrontIcon className="qc-row-icon" aria-hidden="true" />
      <span>
        <strong>{available ? (ar ? `متوفر في المتجر: ${name}، ${area}` : `In stock at ${name}, ${area}`) : (ar ? `غير متوفر حاليًا في ${name}، ${area}` : `Out of stock at ${name}, ${area}`)}</strong>
        <small>{ar ? 'اضغط لعرض العنوان وطريقة الوصول' : 'Tap for the shop address and directions'}</small>
      </span>
      <ChevronRightIcon className="pdp-info-chevron" aria-hidden="true" />
    </summary>
    <div className="pdp-store-body">
      <p>{ar ? shop.ar.address : shop.address}</p>
      <p><a href={`tel:${shop.phone}`} dir="ltr">{shop.phoneDisplay}</a> · <a href={branchMapsUrl(shop)} rel="noopener" target="_blank">{ar ? 'افتح في خرائط Google' : 'Open in Google Maps'}</a></p>
    </div>
  </details>;
}
