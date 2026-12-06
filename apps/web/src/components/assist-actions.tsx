'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { track } from '../lib/analytics/client';
import { whatsappLink } from '../lib/storefront/contact';
import { analyticsTerm, cleanTerm, assistMessage, displayTerm, matchAssisted, missingTerm, type AssistedItem, type MissingSection } from '../lib/storefront/missing';
import { businessContact } from '../lib/policies';

type Source = 'not_found' | 'assisted_page' | 'search_empty' | 'out_of_stock';
type Props = {
  locale: 'en' | 'ar'; source: Source; profile: { verified: boolean; whatsapp: string } | null; assisted: readonly AssistedItem[];
  /** Given for search and stock; a missing page works it out from its own address. */
  term?: string; section?: MissingSection;
};

const text = {
  en: {
    ask: 'Chat with our pharmacist on WhatsApp', call: 'Call the pharmacy', reassure: 'No sign-up needed. Your message goes straight to the pharmacy.',
    missingTitle: 'Can’t find what you need? Ask our pharmacist', missingBody: 'That page has moved or is no longer available, but you don’t have to hunt for it. Tell our pharmacist what you’re looking for on WhatsApp and we’ll check it, suggest an alternative or point you to the right product.',
    assistedTitle: (term: string) => `${term}: ask our pharmacist`, assistedBody: 'This item is supplied by our pharmacist and is not sold through the website. Message us on WhatsApp and the pharmacist will tell you whether it is available and what is needed.',
    assistedNote: 'Prescription medicines are only supplied after the pharmacist has reviewed a valid prescription.',
    searchTitle: (term: string) => `Can’t find ${term}?`, searchBody: 'Our pharmacist can check availability and suggest an alternative. Send a message on WhatsApp.',
    stockTitle: 'Out of stock online', stockBody: 'Ask our pharmacist whether it is available in store or when it will be back.',
  },
  ar: {
    ask: 'تحدث مع الصيدلي عبر واتساب', call: 'اتصل بالصيدلية', reassure: 'بدون تسجيل. رسالتك تصل مباشرة إلى الصيدلية.',
    missingTitle: 'لم تجد ما تحتاجه؟ اسأل الصيدلي', missingBody: 'هذه الصفحة لم تعد متاحة، لكن لا داعي للبحث وحدك. أخبر الصيدلي عبر واتساب بما تحتاجه وسنتحقق من توفره أو نقترح بديلاً أو نرشدك إلى المنتج المناسب.',
    assistedTitle: (term: string) => `${term}: اسأل الصيدلي`, assistedBody: 'يتم صرف هذا المنتج عن طريق الصيدلي ولا يُباع عبر الموقع. راسلنا عبر واتساب وسيخبرك الصيدلي بتوفره وبما يلزم.',
    assistedNote: 'لا تُصرف الأدوية التي تستلزم وصفة طبية إلا بعد أن يراجع الصيدلي وصفة طبية سارية.',
    searchTitle: (term: string) => `لم تجد ${term}؟`, searchBody: 'يستطيع الصيدلي التحقق من التوفر واقتراح بديل. أرسل رسالة عبر واتساب.',
    stockTitle: 'غير متوفر عبر الموقع', stockBody: 'اسأل الصيدلي إن كان متوفراً في الصيدلية أو متى سيعود.',
  },
} as const;

/** The pharmacist call to action for a visitor who hit a dead end. A plain link to WhatsApp: it works without scripts, and the
 *  click is counted by the page-wide contact listener from the data attributes below (words and place only, never the message). */
export function AssistActions({ locale, source, profile, assisted, term: given, section: givenSection }: Props) {
  const pathname = usePathname();
  const fromAddress = source === 'not_found' ? missingTerm(pathname) : null;
  const term = given ?? fromAddress?.term ?? '';
  const section: MissingSection = givenSection ?? fromAddress?.section ?? 'other';
  const item = term ? matchAssisted(term, assisted) : undefined;
  const t = text[locale];
  const shown = displayTerm(item ? (locale === 'ar' && item.nameAr ? item.nameAr : item.name) : cleanTerm(term));
  const message = assistMessage(locale, term || null, source === 'out_of_stock' ? 'stock' : source === 'search_empty' ? 'search' : item ? 'assisted' : 'missing');
  // The owner chose to count the words, medicine names included: they show which removed pages, searches and sold-out items bring demand.
  const known = analyticsTerm(term);
  useEffect(() => {
    if (source === 'not_found' || source === 'assisted_page') track(source === 'assisted_page' ? 'assist_page_viewed' : 'not_found_viewed', { missing_section: section, ...(known ? { missing_term: known } : {}), assisted: Boolean(item), locale });
  }, [source, section, known, item, locale]);
  const [title, body] = source === 'out_of_stock' ? [t.stockTitle, t.stockBody]
    : item ? [t.assistedTitle(shown), t.assistedBody]
    : source === 'search_empty' ? [t.searchTitle(shown), t.searchBody]
    : [t.missingTitle, t.missingBody];
  const Heading = source === 'not_found' || source === 'assisted_page' ? 'h1' : 'h2';
  return <div className="assist-card" data-assisted={item ? 'true' : undefined}>
    <Heading>{title}</Heading>
    <p>{body}</p>
    {item ? <p className="assist-note">{t.assistedNote}</p> : null}
    <div className="assist-actions">
      <a className="assist-whatsapp" href={whatsappLink(profile, message)} target="_blank" rel="noopener noreferrer"
        data-contact-source={source} data-missing-section={source === 'not_found' || source === 'assisted_page' ? section : undefined} data-missing-term={known || undefined} data-assisted={item ? 'true' : undefined}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.91 11.91 0 0 0 12.05 0C5.49 0 .15 5.34.15 11.9c0 2.1.55 4.15 1.6 5.96L.05 24l6.28-1.65a11.9 11.9 0 0 0 5.7 1.45h.01C18.6 23.8 23.95 18.46 23.95 11.9c0-3.18-1.24-6.17-3.43-8.42Z" /></svg>
        <span>{t.ask}</span><span className="sr-only">{locale === 'ar' ? ' (يفتح في نافذة جديدة)' : ' (opens in a new tab)'}</span>
      </a>
      <a className="assist-call" href={`tel:${businessContact.telephone}`} dir="ltr">{t.call}: {businessContact.telephone.replace(/^\+971(\d{2})(\d{3})(\d{4})$/, '+971 $1 $2 $3')}</a>
    </div>
    <p className="assist-reassure">{t.reassure}</p>
  </div>;
}
