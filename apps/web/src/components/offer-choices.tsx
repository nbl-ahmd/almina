'use client';
import { Checkbox } from './ui/checkbox';
import { EnvelopeIcon, WhatsAppIcon } from './storefront-icons';
import { consentCopy } from '../lib/account/consent-copy';
import type { Locale } from '../lib/i18n';

export type OfferChoice = { email: boolean; whatsapp: boolean };

/** The two marketing opt-ins as large, tappable rows. Both always start empty: under the UAE data law consent has to be a clear,
 *  unambiguous act of the shopper's own, and WhatsApp asks that the opt-in names the business and the channel. Each row names Al Mina
 *  Pharmacy and its channel, so one tap is one specific choice. WhatsApp comes first because most shoppers here reach us there. */
export function OfferChoices({ id, locale, value, onChange, ask, whatsappHelp, lead, heading, disabled = false, className = '' }: {
  id: string; locale: Locale; value: OfferChoice; onChange: (next: OfferChoice) => void; ask: { email: boolean; whatsapp: boolean };
  whatsappHelp: string; lead?: string; heading?: string; disabled?: boolean; className?: string;
}) {
  const copy = consentCopy(locale);
  const rows = [
    ask.whatsapp ? { key: 'whatsapp' as const, label: copy.whatsappLabel, help: whatsappHelp, Icon: WhatsAppIcon } : null,
    ask.email ? { key: 'email' as const, label: copy.emailLabel, help: copy.emailHelp, Icon: EnvelopeIcon } : null,
  ].filter(row => row !== null);
  if (!rows.length) return null;
  return <fieldset className={`offer-choices ${className}`.trim()} disabled={disabled} aria-describedby={`${id}-lead`}>
    <legend className="offer-choices-heading">{heading ?? copy.optionalHeading}</legend>
    <p id={`${id}-lead`} className="offer-choices-lead">{lead ?? copy.optionalLead}</p>
    <div className="offer-choices-rows">
      {rows.map(row => {
        const checked = value[row.key], inputId = `${id}-${row.key}`;
        return <label key={row.key} htmlFor={inputId} className="offer-choice" data-channel={row.key} data-checked={checked}>
          <span className="offer-choice-icon" aria-hidden="true"><row.Icon weight={row.key === 'whatsapp' ? 'fill' : 'duotone'} /></span>
          <span className="offer-choice-text"><strong id={`${inputId}-label`}>{row.label}</strong><small id={`${inputId}-help`}>{row.help}</small></span>
          <Checkbox id={inputId} className="offer-choice-box" checked={checked} aria-labelledby={`${inputId}-label`} aria-describedby={`${inputId}-help`}
            onCheckedChange={next => onChange({ ...value, [row.key]: next === true })} />
        </label>;
      })}
    </div>
  </fieldset>;
}
