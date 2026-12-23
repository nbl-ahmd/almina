import 'server-only';
import { getAssistedItems } from './growth';
import { brandSlug } from '../catalog/merchandising';
import { matchAssisted, missingTerm, type AssistedItem } from '../storefront/missing';

/** A removed address for something the pharmacy supplies only through the pharmacist: it stays a real, indexable page (not sold online,
 *  ask the pharmacist) instead of a dead end. `path` is the one address search engines should keep. */
export type AssistedPage = { item: AssistedItem; term: string; path: string };

export async function assistedPage(address: string): Promise<AssistedPage | null> {
  const found = missingTerm(address);
  if (!found || (found.section !== 'products' && found.section !== 'brands')) return null;
  const item = matchAssisted(found.term, await getAssistedItems());
  return item ? { item, term: found.term, path: `/brands/${brandSlug(item.name)}` } : null;
}

export function assistedMetadata(page: AssistedPage, locale: 'en' | 'ar') {
  const name = locale === 'ar' && page.item.nameAr ? page.item.nameAr : page.item.name;
  return locale === 'ar'
    ? { title: `${name}: اسأل الصيدلي في رأس الخيمة`, description: `${name} يُصرف عن طريق الصيدلي في صيدلية الميناء برأس الخيمة بعد مراجعة وصفة طبية سارية. راسل الصيدلي عبر واتساب لمعرفة التوفر.` }
    : { title: `${name}: ask our pharmacist in Ras Al Khaimah`, description: `${name} is supplied by the pharmacist at Al Mina Pharmacy in Ras Al Khaimah after a valid prescription is reviewed. Message the pharmacist on WhatsApp to check availability.` };
}
