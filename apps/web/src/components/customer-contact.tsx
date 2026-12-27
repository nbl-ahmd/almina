'use client';
import { useState, useRef, type FormEvent } from 'react';
import { accountRequest } from '../lib/account/request';
import { track } from '../lib/analytics/client';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Field, FieldLabel, FieldDescription } from './ui/field';
import { Checkbox } from './ui/checkbox';
import { consentCopy } from '../lib/account/consent-copy';
import { useAccountCopy } from './account-locale';
import { detailError, normalizeContactNumbers } from '../lib/checkout/validation';
import { formatPhone } from '@almina/contracts/phone';
import { ContactNumbers, contactNumbers } from './phone-field';

export type CustomerContact = { email: string; name?: string; mobile?: string; whatsapp?: string | undefined };
/** Collected once after verified sign-in, editable later. Never stores identity or contact details on the device.
 *  The first time (no onCancel) it also offers the two marketing opt-ins, both unticked: consent must be an action. */
export function CustomerContactForm({ customer, onSaved, onCancel }: { onCancel?: () => void; customer: CustomerContact; onSaved: (contact: {name:string;mobile:string;whatsapp?:string|undefined}) => Promise<void> }) {
  const { locale } = useAccountCopy(), ar = locale === 'ar', consent = consentCopy(locale), welcome = !onCancel;
  const [marketingEmail,setMarketingEmail]=useState(false),[marketingWhatsapp,setMarketingWhatsapp]=useState(false),[numbers,setNumbers]=useState(()=>contactNumbers(customer));
  const nameInput=useRef<HTMLInputElement>(null);
  const [invalid,setInvalid]=useState<{name?:string;mobile?:string;whatsapp?:string}>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget, data = new FormData(form);
    const fields = normalizeContactNumbers({ mobile: numbers.mobile, ...(numbers.whatsapp === null ? {} : { whatsapp: numbers.whatsapp }) });
    const contact = { name: String(data.get('name') ?? '').trim(), mobile: String(fields.mobile), ...(typeof fields.whatsapp === 'string' ? { whatsapp: fields.whatsapp } : {}) };
    const mobileIssue = detailError('mobile', contact.mobile, locale), whatsappIssue = contact.whatsapp === undefined ? undefined : detailError('whatsapp', contact.whatsapp, locale);
    const issues={...(!contact.name?{name:ar?'أدخل اسمك الكامل.':'Enter your full name.'}:{}),...(mobileIssue?{mobile:mobileIssue}:{}),...(whatsappIssue?{whatsapp:whatsappIssue}:{})};
    setInvalid(issues);
    if(issues.name){nameInput.current?.focus();return;}
    if(issues.mobile||issues.whatsapp){form.querySelector<HTMLInputElement>(`[data-phone-for="${issues.mobile?'mobile':'whatsapp'}"]`)?.focus();return;}
    setBusy(true); setError('');
    try {
      await accountRequest('profile', contact);
      // Saved after the mobile, because WhatsApp consent is bound to the number on the account. A failure here leaves both
      // channels off (the safe default) and never blocks the shopper; they can opt in later in their account.
      if (welcome && (marketingEmail || marketingWhatsapp)) await accountRequest('preferences', { marketingEmail, marketingWhatsapp }).catch(() => undefined);
      if (welcome) track('offers_choice', { offers_place: 'signup', offers_email: marketingEmail, offers_whatsapp: marketingWhatsapp });
      await onSaved({ ...contact, whatsapp: contact.whatsapp });
    }
    catch { setError(ar ? 'تعذر حفظ التفاصيل. حاول مجدداً.' : 'Could not save your details. Please try again.'); }
    finally { setBusy(false); }
  }
  return <section className="customer-contact account-card mx-auto w-full max-w-[440px]" aria-labelledby="contact-profile-heading">
    <h1 id="contact-profile-heading" className="text-2xl">{ar?'تفاصيل التواصل':'Your contact details'}</h1>
    <p className="text-sm">{ar?'احفظها مرة واحدة لإتمام طلباتك القادمة أسرع.':'Save these once for faster checkout next time.'}</p>
    <p className="text-sm"><bdi>{customer.email}</bdi></p>
    <form onSubmit={save} className="grid w-full gap-4" aria-busy={busy} onChange={()=>{setInvalid({});setError('');}}>
      <Field data-invalid={!!invalid.name}><FieldLabel htmlFor="profile-name">{ar?'الاسم الكامل':'Full name'}</FieldLabel><Input ref={nameInput} aria-invalid={!!invalid.name} aria-describedby={invalid.name?'profile-name-error':undefined} id="profile-name" name="name" defaultValue={customer.name} required maxLength={200} autoComplete="name" disabled={busy}/>{invalid.name?<p id="profile-name-error" role="alert" className="m-0 text-sm">{invalid.name}</p>:null}</Field>
      <ContactNumbers id="profile-numbers" ids={{mobile:'profile-mobile',whatsapp:'profile-whatsapp'}} value={numbers} onChange={next=>{setNumbers(next);setInvalid({});setError('');}} locale={locale} disabled={busy} errors={invalid}/>
      {welcome?<fieldset className="m-0 grid gap-3 border-0 p-0">
        <legend className="mb-1 p-0 text-sm font-semibold">{consent.optionalHeading}</legend>
        <p className="m-0 text-xs leading-5">{consent.optionalLead}</p>
        <Field orientation="horizontal" className="items-start"><Checkbox id="profile-marketing-email" className="mt-0.5" checked={marketingEmail} disabled={busy} onCheckedChange={value=>setMarketingEmail(value===true)} aria-describedby="profile-marketing-email-help"/><div className="grid gap-0.5"><FieldLabel htmlFor="profile-marketing-email" className="cursor-pointer">{consent.emailLabel}</FieldLabel><FieldDescription id="profile-marketing-email-help" className="text-xs">{consent.emailHelp}</FieldDescription></div></Field>
        <Field orientation="horizontal" className="items-start"><Checkbox id="profile-marketing-whatsapp" className="mt-0.5" checked={marketingWhatsapp} disabled={busy} onCheckedChange={value=>setMarketingWhatsapp(value===true)} aria-describedby="profile-marketing-whatsapp-help"/><div className="grid gap-0.5"><FieldLabel htmlFor="profile-marketing-whatsapp" className="cursor-pointer">{consent.whatsappLabel}</FieldLabel><FieldDescription id="profile-marketing-whatsapp-help" className="text-xs">{consent.whatsappHelp(formatPhone(numbers.whatsapp ?? numbers.mobile))}</FieldDescription></div></Field>
      </fieldset>:null}
      {error?<p role="alert" className="text-sm">{error}</p>:null}
      <Button type="submit" disabled={busy}>{busy?(ar?'جارٍ الحفظ…':'Saving…'):(ar?'حفظ ومتابعة':'Save and continue')}</Button>
      {onCancel?<Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>{ar?'إلغاء':'Cancel'}</Button>:null}
    </form>
  </section>;
}
