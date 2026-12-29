'use client';
import { useState } from 'react';
import { formatPhone } from '@almina/contracts/phone';
import { consentCopy } from '../lib/account/consent-copy';
import { accountRequest } from '../lib/account/request';
import { track } from '../lib/analytics/client';
import type { Locale } from '../lib/i18n';
import { Button } from './ui/button';
import { OfferChoices } from './offer-choices';

/** Asked once the order is safely placed, of a signed-in shopper who has not said yes to a channel. Both boxes start empty and "No, thanks"
 *  is as easy as yes: consent has to be the shopper's own action. Only what is ticked here is sent: WhatsApp agreed at checkout may belong to
 *  the number on that order, not the one on the account. */
export function AfterOrderOffers({ locale, email, whatsapp, number }: { locale: Locale; email: boolean; whatsapp: boolean; number: string }) {
  const copy = consentCopy(locale);
  const [choice, setChoice] = useState({ email: false, whatsapp: false }), [state, setState] = useState<'open' | 'busy' | 'done' | 'closed'>('open'), [failed, setFailed] = useState(false);
  const askEmail = !email, askWhatsapp = !whatsapp && !!number;
  if (state === 'closed' || (!askEmail && !askWhatsapp)) return null;
  if (state === 'done') return <div role="status"><p className="m-0 text-sm">{copy.orderDone}</p></div>;
  function answered(accepted: { email: boolean; whatsapp: boolean }) { track('offers_choice', { offers_place: 'order', offers_email: accepted.email, offers_whatsapp: accepted.whatsapp }); }
  async function save() {
    setState('busy'); setFailed(false);
    try { await accountRequest('preferences', { ...(choice.email ? { marketingEmail: true } : {}), ...(choice.whatsapp ? { marketingWhatsapp: true } : {}) }); answered(choice); setState('done'); }
    catch { setFailed(true); setState('open'); }
  }
  return <div role="region" className="after-order-offers grid gap-3 text-start" aria-label={copy.orderHeading}>
    <OfferChoices id="after-order" locale={locale} heading={copy.orderHeading} lead={copy.orderLead} disabled={state === 'busy'} value={choice} onChange={setChoice}
      ask={{ email: askEmail, whatsapp: askWhatsapp }} whatsappHelp={copy.whatsappHelp(formatPhone(number))} />
    {failed ? <p role="alert" className="m-0 text-sm">{copy.saveFailed}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="button" disabled={state === 'busy' || (!choice.email && !choice.whatsapp)} onClick={() => void save()}>{copy.orderAction}</Button><Button type="button" variant="ghost" disabled={state === 'busy'} onClick={() => { answered({ email: false, whatsapp: false }); setState('closed'); }}>{copy.orderSkip}</Button></div>
  </div>;
}
