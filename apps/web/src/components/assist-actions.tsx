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
    ask: 'Ask our pharmacist on WhatsApp', call: 'Call the pharmacy',
    missingTitle: 'We couldn’t find that page', missingBody: 'Ask our pharmacist to help you with this. Send a message on WhatsApp and we will point you to the right product or tell you what we can do.',
    termTitle: (term: string) => `Looking for ${term}?`, termBody: 'That page is no longer on our site, but our pharmacist can help. Send a message on WhatsApp and we will check what is available for you.',
    assistedTitle: (term: string) => `${term}: ask our pharmacist`, assistedBody: 'This item is supplied by our pharmacist and is not sold through the website. Message us on WhatsApp and the pharmacist will tell you whether it is available and what is needed.',
    assistedNote: 'Prescription medicines are only supplied after the pharmacist has reviewed a valid prescription.',
    searchTitle: (term: string) => `Can’t find ${term}?`, searchBody: 'Our pharmacist can check availability and suggest an alternative. Send a message on WhatsApp.',
    stockTitle: 'Out of stock online', stockBody: 'Ask our pharmacist whether it is available in store or when it will be back.',
  },
  ar: {
    ask: 'اسأل الصيدلي عبر واتساب', call: 'اتصل بالصيدلية',
    missingTitle: 'لم نعثر على هذه الصفحة', missingBody: 'اطلب من الصيدلي مساعدتك. أرسل رسالة عبر واتساب وسنرشدك إلى المنتج المناسب أو نخبرك بما يمكننا فعله.',
    termTitle: (term: string) => `تبحث عن ${term}؟`, termBody: 'هذه الصفحة لم تعد على موقعنا، لكن الصيدلي يستطيع مساعدتك. أرسل رسالة عبر واتساب وسنتحقق مما هو متوفر لك.',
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
  const message = assistMessage(locale, term || null, source === 'out_of_stock' ? 'stock' : source === 'search_empty' ? 'search' : 'missing');
  // The owner chose to count the words, medicine names included: they show which removed pages, searches and sold-out items bring demand.
  const known = analyticsTerm(term);
  useEffect(() => {
    if (source === 'not_found' || source === 'assisted_page') track(source === 'assisted_page' ? 'assist_page_viewed' : 'not_found_viewed', { missing_section: section, ...(known ? { missing_term: known } : {}), assisted: Boolean(item), locale });
  }, [source, section, known, item, locale]);
  const [title, body] = source === 'out_of_stock' ? [t.stockTitle, t.stockBody]
    : item ? [t.assistedTitle(shown), t.assistedBody]
    : source === 'search_empty' ? [t.searchTitle(shown), t.searchBody]
    : term ? [t.termTitle(shown), t.termBody] : [t.missingTitle, t.missingBody];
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
  </div>;
}
