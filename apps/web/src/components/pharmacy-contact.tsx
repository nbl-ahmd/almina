import { PhoneIcon, WhatsAppIcon } from './storefront-icons';
import { businessContact } from '../lib/policies';
import type { Locale } from '../lib/i18n';

/** The one help block of the shop (home, cart, listings): a question, one line, and the two ways to reach a person.
 *  It promises nothing about reply times, and never says a pharmacist is online. */
export function PharmacyHelp({ locale, title, body, className = '' }: { locale: Locale; title: string; body: string; className?: string }) {
  const ar = locale === 'ar';
  return <section className={`qc-help ${className}`.trim()} aria-label={title}>
    <div className="qc-help-text"><h2>{title}</h2><p>{body}</p></div>
    <div className="qc-help-actions">
      <a className="qc-help-whatsapp" href={businessContact.whatsapp} target="_blank" rel="noopener noreferrer"><WhatsAppIcon weight="fill" aria-hidden="true" />{ar ? 'واتساب' : 'WhatsApp'}</a>
      <a href={`tel:${businessContact.telephone}`}><PhoneIcon aria-hidden="true" />{ar ? 'اتصال' : 'Call us'}</a>
    </div>
  </section>;
}
