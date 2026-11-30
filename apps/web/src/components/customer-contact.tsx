'use client';
import { useState, useRef, type FormEvent } from 'react';
import { accountRequest } from '../lib/account/request';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Field, FieldLabel } from './ui/field';
import { useAccountCopy } from './account-locale';
import { normalizeCheckoutMobile } from '../lib/checkout/validation';

export type CustomerContact = { email: string; name?: string; mobile?: string };
/** Collected once after verified sign-in, editable later. Never stores identity or contact details on the device. */
export function CustomerContactForm({ customer, onSaved, onCancel }: { onCancel?: () => void; customer: CustomerContact; onSaved: (contact: {name:string;mobile:string}) => Promise<void> }) {
  const { locale } = useAccountCopy(), ar = locale === 'ar';
  const nameInput=useRef<HTMLInputElement>(null),mobileInput=useRef<HTMLInputElement>(null);
  const [invalid,setInvalid]=useState<{name?:string;mobile?:string}>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const data = new FormData(event.currentTarget);
    const contact = { name: String(data.get('name') ?? '').trim(), mobile: normalizeCheckoutMobile(String(data.get('mobile') ?? '')) };
    const issues={...(!contact.name?{name:ar?'أدخل اسمك الكامل.':'Enter your full name.'}:{}),...(!/^\+?[0-9]{9,15}$/.test(contact.mobile)?{mobile:ar?'أدخل رقم هاتف صحيحاً.':'Enter a valid mobile number.'}:{})};
    setInvalid(issues);
    if(issues.name||issues.mobile){(issues.name?nameInput:mobileInput).current?.focus();return;}
    setBusy(true); setError('');
    try { await accountRequest('profile', contact); await onSaved(contact); }
    catch { setError(ar ? 'تعذر حفظ التفاصيل. حاول مجدداً.' : 'Could not save your details. Please try again.'); }
    finally { setBusy(false); }
  }
  return <section className="customer-contact account-card mx-auto w-full max-w-[440px]" aria-labelledby="contact-profile-heading">
    <h1 id="contact-profile-heading" className="text-2xl">{ar?'تفاصيل التواصل':'Your contact details'}</h1>
    <p className="text-sm">{ar?'احفظها مرة واحدة لإتمام طلباتك القادمة أسرع.':'Save these once for faster checkout next time.'}</p>
    <p className="text-sm"><bdi>{customer.email}</bdi></p>
    <form onSubmit={save} className="grid w-full gap-4" aria-busy={busy} onChange={()=>{setInvalid({});setError('');}}>
      <Field data-invalid={!!invalid.name}><FieldLabel htmlFor="profile-name">{ar?'الاسم الكامل':'Full name'}</FieldLabel><Input ref={nameInput} aria-invalid={!!invalid.name} aria-describedby={invalid.name?'profile-name-error':undefined} id="profile-name" name="name" defaultValue={customer.name} required maxLength={200} autoComplete="name" disabled={busy}/>{invalid.name?<p id="profile-name-error" role="alert" className="m-0 text-sm">{invalid.name}</p>:null}</Field>
      <Field data-invalid={!!invalid.mobile}><FieldLabel htmlFor="profile-mobile">{ar?'رقم الهاتف':'Mobile number'}</FieldLabel><Input ref={mobileInput} aria-invalid={!!invalid.mobile} aria-describedby={invalid.mobile?'profile-mobile-error':undefined} id="profile-mobile" name="mobile" defaultValue={customer.mobile} type="tel" inputMode="tel" required maxLength={24} autoComplete="tel" disabled={busy}/>{invalid.mobile?<p id="profile-mobile-error" role="alert" className="m-0 text-sm">{invalid.mobile}</p>:null}</Field>
      {error?<p role="alert" className="text-sm">{error}</p>:null}
      <Button type="submit" disabled={busy}>{busy?(ar?'جارٍ الحفظ…':'Saving…'):(ar?'حفظ ومتابعة':'Save and continue')}</Button>
      {onCancel?<Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>{ar?'إلغاء':'Cancel'}</Button>:null}
    </form>
  </section>;
}
