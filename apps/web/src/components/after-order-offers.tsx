'use client';
import { useState } from 'react';
import { formatPhone } from '@almina/contracts/phone';
import { consentCopy } from '../lib/account/consent-copy';
import { accountRequest } from '../lib/account/request';
import { track } from '../lib/analytics/client';
import type { Locale } from '../lib/i18n';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Field, FieldDescription, FieldLabel } from './ui/field';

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
  const rows = [askEmail ? { key: 'email' as const, label: copy.emailLabel, help: copy.emailHelp } : null, askWhatsapp ? { key: 'whatsapp' as const, label: copy.whatsappLabel, help: copy.whatsappHelp(formatPhone(number)) } : null].filter(row => row !== null);
  return <div role="region" className="grid gap-3 text-start" aria-labelledby="after-order-offers">
    <div><h2 id="after-order-offers" className="mb-1 text-base font-semibold">{copy.orderHeading}</h2><p className="m-0 text-sm leading-6">{copy.orderLead}</p></div>
    {rows.map(row => <Field key={row.key} orientation="horizontal" className="items-start"><Checkbox id={`after-order-${row.key}`} className="mt-0.5" checked={choice[row.key]} disabled={state === 'busy'} onCheckedChange={value => setChoice(current => ({ ...current, [row.key]: value === true }))} aria-describedby={`after-order-${row.key}-help`} /><div className="grid gap-0.5"><FieldLabel htmlFor={`after-order-${row.key}`} className="cursor-pointer">{row.label}</FieldLabel><FieldDescription id={`after-order-${row.key}-help`} className="text-xs">{row.help}</FieldDescription></div></Field>)}
    {failed ? <p role="alert" className="m-0 text-sm">{copy.saveFailed}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="button" disabled={state === 'busy' || (!choice.email && !choice.whatsapp)} onClick={() => void save()}>{copy.orderAction}</Button><Button type="button" variant="ghost" disabled={state === 'busy'} onClick={() => { answered({ email: false, whatsapp: false }); setState('closed'); }}>{copy.orderSkip}</Button></div>
  </div>;
}
