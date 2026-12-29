'use client';
import { DeliveryPinPicker } from './delivery-pin-picker';
import { deliveryEmirates, type DeliveryPoint } from '@almina/contracts';
import { useAccountCopy } from './account-locale';
import { formatPhone, isPhone, isUaeMobile } from '@almina/contracts/phone';
import { ContactNumbers, contactNumbers } from './phone-field';
import { detailError, normalizeContactNumbers } from '../lib/checkout/validation';
import { emirateLabel } from '../lib/i18n';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Checkbox } from './ui/checkbox';
import { NativeSelect } from './ui/native-select';
import { Field, FieldLabel, FieldGroup } from './ui/field';
import { MapPinIcon } from './storefront-icons';
import { AddressSkeleton } from './account/account-skeleton';
import { useEffect, useRef, useState, type FormEvent } from 'react';

type Address = { coordinates?: DeliveryPoint; id: string; label: string; name: string; mobile: string; whatsapp?: string | undefined; emirate: string; city: string; address: string; buildingname: string; flatno: string; note: string; maplink: string; isDefault: boolean; createdAt: string };
type AddressDraft = Omit<Address, 'id' | 'createdAt'>;
const limit = 10;
const empty: AddressDraft = { label: 'Home', name: '', mobile: '', emirate: 'Ras al-Khaimah', city: '', address: '', buildingname: '', flatno: '', note: '', maplink: '', isDefault: false };

async function request(body?: unknown) {
  const response = await fetch('/api/customer/addresses', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error(response.status === 401 ? 'Your session expired. Sign in again to manage saved addresses.' : response.status === 409 ? 'You can save up to 10 delivery addresses.' : 'Unable to update saved addresses. Please try again.');
  return (await response.json() as { data: Address[] }).data;
}
function draftOf(item: Address): AddressDraft { const { id: _id, createdAt: _createdAt, ...data } = item; void _id; void _createdAt; return data; }
/** Older addresses may lack a building or hold a number the rider cannot call; those are opened for correction instead. */
const needsCorrection = (item: AddressDraft) => !isUaeMobile(item.mobile) || !item.buildingname.trim() || (item.whatsapp !== undefined && !isPhone(item.whatsapp));

export function CustomerAddressBook() {
  const { a, locale } = useAccountCopy(), ar = locale === 'ar';
  const [items, setItems] = useState<Address[]>([]), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<AddressDraft>(empty);
  /** null: closed. '': a new address. Otherwise the address being edited. */
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState('');
  const [message, setMessage] = useState(''), [failed, setFailed] = useState(false);
  const [phoneErrors, setPhoneErrors] = useState<{ mobile?: string; whatsapp?: string }>({});
  const form = useRef<HTMLFormElement>(null), title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    void request().then(rows => { if (active) setItems(rows); })
      .catch(error => { if (active) { setMessage((error as Error).message); setFailed(true); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (editing !== null) form.current?.querySelector<HTMLInputElement>('input')?.focus(); }, [editing]);

  function open(item?: Address) {
    setPhoneErrors({}); setRemoving(''); setMessage(''); setFailed(false);
    setDraft(item ? draftOf(item) : { ...empty, isDefault: !items.length });
    setEditing(item?.id ?? '');
  }
  function close() { setEditing(null); setMessage(''); setFailed(false); setPhoneErrors({}); title.current?.focus(); }
  function setNumbers(next: { mobile: string; whatsapp: string | null }) {
    const { whatsapp: _old, ...rest } = draft; void _old;
    setPhoneErrors({}); setDraft({ ...rest, mobile: next.mobile, ...(next.whatsapp === null ? {} : { whatsapp: next.whatsapp }) });
  }
  function changeLocation(field: 'address' | 'city' | 'emirate', value: string) {
    const { coordinates: _old, ...rest } = draft; void _old;
    setDraft({ ...rest, [field]: value, maplink: '' });
  }
  async function run(body: unknown, done: string) {
    setBusy(true); setMessage(''); setFailed(false);
    try { setItems(await request(body)); setMessage(done); return true; }
    catch (error) { setMessage((error as Error).message); setFailed(true); return false; }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = normalizeContactNumbers({ ...draft }) as AddressDraft;
    const mobile = detailError('mobile', address.mobile, locale), whatsapp = address.whatsapp === undefined ? undefined : detailError('whatsapp', address.whatsapp, locale);
    if (mobile || whatsapp) {
      setPhoneErrors({ ...(mobile ? { mobile } : {}), ...(whatsapp ? { whatsapp } : {}) });
      event.currentTarget.querySelector<HTMLInputElement>(`[data-phone-for="${mobile ? 'mobile' : 'whatsapp'}"]`)?.focus();
      return;
    }
    if (await run({ operation: editing ? 'update' : 'add', addressId: editing || crypto.randomUUID(), address }, 'Address saved.')) { close(); setMessage('Address saved.'); }
  }
  async function remove(id: string) { if (await run({ operation: 'delete', addressId: id }, 'Address removed.')) { setRemoving(''); if (editing === id) setEditing(null); title.current?.focus(); } }
  function makeDefault(item: Address) {
    const address = draftOf(item);
    if (needsCorrection(address)) { open(item); setFailed(true); setMessage('Check the phone number and building for this address, then save it.'); return; }
    void run({ operation: 'update', addressId: item.id, address: { ...address, isDefault: true } }, 'Default address updated.');
  }

  const field = (key: 'label' | 'name' | 'city' | 'address' | 'buildingname' | 'flatno' | 'note', index: number, label: string, options: { max: number; optional?: boolean; wide?: boolean; autoComplete?: string; placeholder?: string } ) =>
    <Field className={options.wide ? 'sm:col-span-2' : undefined}><FieldLabel htmlFor={`customer-address-book-field-${index}`}>{a(label)}</FieldLabel>
      <Input id={`customer-address-book-field-${index}`} required={!options.optional} maxLength={options.max} autoComplete={options.autoComplete} placeholder={options.placeholder ? a(options.placeholder) : undefined} value={draft[key]}
        onChange={event => key === 'city' || key === 'address' ? changeLocation(key, event.target.value) : setDraft({ ...draft, [key]: event.target.value })} /></Field>;
  // A saved address may name an emirate outside the current list; it stays selectable so opening the form never changes it.
  const emirates = (deliveryEmirates as readonly string[]).includes(draft.emirate) ? deliveryEmirates : [draft.emirate, ...deliveryEmirates];

  // While the form is open its messages sit beside the Save button, where the shopper is looking.
  const feedback = message ? <p role={failed ? 'alert' : 'status'} className="account-message" data-tone={failed ? 'error' : 'success'}>{a(message)}</p> : null;

  return <section className="account-card address-book" aria-labelledby="address-book-title">
    <div className="address-book-head"><div><h2 id="address-book-title" ref={title} tabIndex={-1} className="account-heading outline-none">{a('Delivery addresses')}</h2><p className="account-note">{a('Saved to your account so checkout is quicker.')}</p></div>
      {editing === null && !loading && items.length < limit ? <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => open()}>{a('Add address')}</Button> : null}</div>
    {editing === null ? feedback : null}
    {loading ? <AddressSkeleton label={a('Loading addresses…')} /> : items.length ? <ul className="address-list">{items.map(item => <li key={item.id} data-default={item.isDefault || undefined}>
      <MapPinIcon className="qc-row-icon address-icon" aria-hidden="true" />
      <div className="address-text"><h3>{item.label}{item.isDefault ? <span className="address-default">{a('Default')}</span> : null}</h3>
        <address>{[item.buildingname, item.flatno, item.address, item.city, emirateLabel(locale, item.emirate)].filter(Boolean).join(ar ? '، ' : ', ')}</address>
        <p>{item.name} · <bdi dir="ltr">{formatPhone(item.mobile)}</bdi>{item.whatsapp ? <> · WhatsApp <bdi dir="ltr">{formatPhone(item.whatsapp)}</bdi></> : null}</p>
        {removing === item.id ? <div className="address-actions" role="group" aria-label={a('Remove this address?')}><span>{a('Remove this address?')}</span><button type="button" className="address-danger" disabled={busy} onClick={() => void remove(item.id)}>{a('Yes, remove')}</button><button type="button" autoFocus disabled={busy} onClick={() => setRemoving('')}>{a('Keep it')}</button></div>
          : <div className="address-actions"><button type="button" disabled={busy} aria-label={`${a('Edit')}: ${item.label}`} onClick={() => open(item)}>{a('Edit')}</button>{!item.isDefault ? <button type="button" disabled={busy} aria-label={`${a('Make default')}: ${item.label}`} onClick={() => makeDefault(item)}>{a('Make default')}</button> : null}<button type="button" disabled={busy} aria-label={`${a('Remove')}: ${item.label}`} onClick={() => setRemoving(item.id)}>{a('Remove')}</button></div>}
      </div></li>)}</ul>
      : editing === null && !failed ? <p className="account-note">{a('No saved addresses yet. Add one to make your next checkout quicker.')}</p> : null}
    {editing !== null ? <form ref={form} className="address-form" onSubmit={submit} aria-busy={busy}><FieldGroup className="grid gap-4 sm:grid-cols-2">
      <h3 className="m-0 text-base font-bold sm:col-span-2">{editing ? a('Edit address') : a('New delivery address')}</h3>
      {field('label', 1, 'Label', { max: 40, placeholder: 'Home, Work…' })}
      {field('name', 2, 'Recipient name', { max: 200, autoComplete: 'name' })}
      <ContactNumbers className="sm:col-span-2" id="address-numbers" ids={{ mobile: 'customer-address-book-field-3', whatsapp: 'customer-address-book-whatsapp' }} label={a('Mobile number')} value={contactNumbers(draft)} onChange={setNumbers} locale={locale} disabled={busy} errors={phoneErrors} />
      <Field><FieldLabel htmlFor="customer-address-book-field-4">{a('Emirate')}</FieldLabel><NativeSelect id="customer-address-book-field-4" required autoComplete="address-level1" value={draft.emirate} onChange={event => changeLocation('emirate', event.target.value)}>{emirates.map(value => <option key={value} value={value}>{emirateLabel(locale, value)}</option>)}</NativeSelect></Field>
      {field('city', 5, 'City / area', { max: 200, autoComplete: 'address-level2' })}
      {field('address', 6, 'Street address', { max: 1000, wide: true, autoComplete: 'street-address' })}
      {field('buildingname', 7, 'Building name or villa number', { max: 200 })}
      {field('flatno', 8, 'Flat / unit (optional)', { max: 200, optional: true })}
      {field('note', 9, 'Delivery note (optional)', { max: 1000, optional: true, wide: true })}
      <div className="sm:col-span-2"><DeliveryPinPicker locale={locale} value={draft.coordinates ?? null} disabled={busy} onChange={point => { const { coordinates: _previous, ...rest } = draft; void _previous; setDraft({ ...rest, maplink: point ? `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}` : '', ...(point ? { coordinates: point } : {}) }); }} onAddress={address => setDraft({ ...draft, address: address.address, city: address.city, emirate: address.emirate })} /></div>
      <Field orientation="horizontal" className="min-h-11 sm:col-span-2"><Checkbox id="customer-address-book-field-10" className="w-5" checked={draft.isDefault} onCheckedChange={value => setDraft({ ...draft, isDefault: value === true })} /><FieldLabel htmlFor="customer-address-book-field-10" className="min-h-11 flex-1 cursor-pointer">{a('Set as my default delivery address')}</FieldLabel></Field>
      {feedback ? <div className="sm:col-span-2">{feedback}</div> : null}
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? a('Saving…') : a('Save address')}</Button><Button variant="ghost" type="button" disabled={busy} onClick={close}>{a('Cancel')}</Button></div>
    </FieldGroup></form> : null}
  </section>;
}
