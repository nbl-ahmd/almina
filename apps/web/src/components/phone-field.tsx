'use client';
import { useState } from 'react';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { composePhone, parsePhone, phoneCountries, phoneCountry, splitPhone } from '@almina/contracts/phone';
import type { Locale } from '../lib/i18n';
import { Input } from './ui/input';
import { Field, FieldLabel } from './ui/field';
import { Checkbox } from './ui/checkbox';

type PhoneFieldProps = {
  id: string; label: string; name: string; value: string; onChange: (value: string) => void;
  locale: Locale; disabled?: boolean | undefined; error?: string | undefined; errorId?: string | undefined;
  /** The contact number is always UAE: +971 is shown and cannot be changed. */
  uaeOnly?: boolean;
};

/** What the box shows for a value set from outside. A UAE-only box keeps a foreign number whole, so it can be seen and replaced. */
function split(value: string, uaeOnly: boolean) {
  const parts = splitPhone(value);
  return uaeOnly && parts.iso !== 'AE' ? { iso: 'AE', national: value } : parts;
}

/** Country code and number. The visible box keeps what was typed; `name` carries the joined international number in a
 *  hidden field, so form reading and validation see one value. Controlled, so saved details can fill it. */
export function PhoneField({ id, label, name, value, onChange, locale, disabled, error, errorId = `${id}-error`, uaeOnly = false }: PhoneFieldProps) {
  const ar = locale === 'ar';
  const [state, setState] = useState(() => ({ value, ...split(value, uaeOnly) }));
  // A value set from outside (saved address, account, restored draft) is split again; our own edits are not.
  if (state.value !== value) setState({ value, ...split(value, uaeOnly) });
  const chosen = phoneCountry(state.iso);
  function emit(iso: string, national: string) {
    const next = composePhone(iso, national);
    setState({ value: next, iso, national });
    onChange(next);
  }
  function type(typed: string) {
    // A pasted or autofilled full number picks its own country.
    if (/^\s*(\+|00)/.test(typed) && parsePhone(typed)) {
      const next = parsePhone(typed)!;
      setState({ value: next, ...split(next, uaeOnly) });
      onChange(next);
    } else emit(state.iso, typed);
  }
  return <Field data-invalid={!!error}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="flex min-w-0 gap-2" dir="ltr">
      {uaeOnly ? <span className="flex min-h-12 shrink-0 items-center phone-code rounded-xl border bg-white px-3 text-sm font-medium tabular-nums">AE +971</span> : <div className="relative flex min-h-12 shrink-0 items-center gap-1 phone-code rounded-xl border bg-white px-3 text-sm font-medium focus-within:outline-2">
        <span aria-hidden="true" className="tabular-nums">{chosen ? `${chosen.iso} +${chosen.dial}` : '+…'}</span>
        <ChevronDownIcon className="size-4" aria-hidden="true" />
        <select className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={ar ? `رمز الدولة — ${label}` : `Country code for ${label}`}
          value={state.iso} disabled={disabled} onChange={event => emit(event.target.value, /^\s*(\+|00)/.test(state.national) ? '' : state.national)}>
          {phoneCountries.map(item => <option key={item.iso} value={item.iso}>{`${ar ? item.ar : item.name} (+${item.dial})`}</option>)}
          <option value="">{ar ? 'دولة أخرى (اكتب + ثم الرمز)' : 'Other country (type + and the code)'}</option>
        </select>
      </div>}
      <Input id={id} data-phone-for={name} className="min-w-0 flex-1" type="tel" inputMode="tel" autoComplete="tel" maxLength={24} required dir="ltr"
        value={state.national} disabled={disabled} onChange={event => type(event.target.value)}
        placeholder={state.iso === 'AE' ? '50 123 4567' : state.iso ? '' : '+…'} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} />
    </div>
    <input type="hidden" name={name} value={value} disabled={disabled} />
    {error ? <p id={errorId} className="field-error" role="alert">{error}</p> : null}
  </Field>;
}

/** `whatsapp: null` means "same number as the phone". */
export type ContactNumbersValue = { mobile: string; whatsapp: string | null };
export function contactNumbers(source?: { mobile?: string | undefined; whatsapp?: string | undefined } | null): ContactNumbersValue {
  return { mobile: source?.mobile ?? '', whatsapp: source?.whatsapp ?? null };
}

export function ContactNumbers({ id, ids, value, onChange, locale, label, disabled, errors, errorIds, className }: {
  /** Prefix for the checkbox. */ id: string; ids: { mobile: string; whatsapp: string }; value: ContactNumbersValue;
  onChange: (value: ContactNumbersValue) => void; locale: Locale; label?: string | undefined; disabled?: boolean | undefined;
  errors?: { mobile?: string | undefined; whatsapp?: string | undefined }; errorIds?: { mobile: string; whatsapp: string }; className?: string;
}) {
  const ar = locale === 'ar', same = value.whatsapp === null;
  return <div className={`grid gap-3 ${className ?? ''}`}>
    <PhoneField uaeOnly id={ids.mobile} name="mobile" label={label ?? (ar ? 'رقم الهاتف' : 'Mobile number')} locale={locale} disabled={disabled}
      value={value.mobile} onChange={mobile => onChange({ ...value, mobile })} error={errors?.mobile} errorId={errorIds?.mobile} />
    <Field orientation="horizontal" className="min-h-11 items-center">
      <Checkbox id={`${id}-same`} checked={same} disabled={disabled} onCheckedChange={checked => onChange({ ...value, whatsapp: checked === true ? null : '' })} />
      <FieldLabel htmlFor={`${id}-same`} className="cursor-pointer">{ar ? 'رقم واتساب هو نفسه' : 'WhatsApp is the same number'}</FieldLabel>
    </Field>
    {same ? null : <PhoneField id={ids.whatsapp} name="whatsapp" label={ar ? 'رقم واتساب' : 'WhatsApp number'} locale={locale} disabled={disabled}
      value={value.whatsapp ?? ''} onChange={whatsapp => onChange({ ...value, whatsapp })} error={errors?.whatsapp} errorId={errorIds?.whatsapp} />}
  </div>;
}
