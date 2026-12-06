import { getLocale } from '../lib/server/i18n';
import { getAssistedItems, getPharmacyProfile } from '../lib/server/growth';
import { AssistActions } from './assist-actions';
import type { MissingSection } from '../lib/storefront/missing';

/** Reads the pharmacy's WhatsApp number and its pharmacist-assisted list, then shows the call to action. When the profile cannot be read it
 *  still works: the link falls back to the published number and nothing is treated as assisted. */
export async function AssistCard({ source, term, section }: { source: 'not_found' | 'assisted_page' | 'search_empty' | 'out_of_stock'; term?: string; section?: MissingSection }) {
  const [locale, profile, assisted] = await Promise.all([getLocale(), getPharmacyProfile().catch(() => null), getAssistedItems()]);
  return <AssistActions locale={locale === 'ar' ? 'ar' : 'en'} source={source} profile={profile ? { verified: profile.verified, whatsapp: profile.whatsapp } : null}
    assisted={assisted} {...(term ? { term } : {})} {...(section ? { section } : {})} />;
}
