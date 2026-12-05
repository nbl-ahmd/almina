'use client';
import { buttonVariants, inputClass, selectClass } from './shadcn/styles';
import { useConfirm } from './confirm-dialog';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { couponCategoryTreeSchema, couponListSchema, couponRecordSchema, type CouponCategoryOption, type CouponRecord } from '@almina/contracts';
import { couponDraft, readCouponDraft, type CouponDraft, type CouponErrors } from '../../lib/admin/coupon-form';
import { GrowthProductPicker } from './growth-product-picker';
import { CouponCategoryPicker, selectedCategories } from './coupon-category-picker';

const secondary = 'min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink';
const primary = 'min-h-11 w-fit rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-2';
const endpoint = '/api/growth/admin/coupons';
const check = 'flex min-h-11 items-center gap-2 text-sm sm:col-span-2';

async function list(after?: string) {
  const response = await fetch(after ? endpoint+'?after='+encodeURIComponent(after) : endpoint);
  if (!response.ok) throw new Error('Could not load coupons.');
  return couponListSchema.parse((await response.json()).data);
}

const aed = (minor: number) => `AED ${(minor / 100).toFixed(2)}`;
const when = (iso: string) => new Intl.DateTimeFormat('en-AE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dubai' }).format(new Date(iso));
const count = (value: number, one: string, many = one + 's') => `${value} ${value === 1 ? one : many}`;
const categoryCount = (rule: { categoryIds: string[]; mainCategoryIds: string[]; subcategoryIds: string[] }) => rule.categoryIds.length + rule.mainCategoryIds.length + rule.subcategoryIds.length;

function scopeSummary(coupon: CouponRecord) {
  const { scope, exclude } = coupon;
  const base = scope.type === 'all' ? 'All eligible products' : scope.type === 'products' ? count(scope.productIds.length, 'selected product') : count(categoryCount(scope), 'category', 'categories');
  const except = [exclude.productIds.length ? count(exclude.productIds.length, 'product') : '', categoryCount(exclude) ? count(categoryCount(exclude), 'category', 'categories') : '', coupon.excludeSaleItems ? 'offer items' : ''].filter(Boolean);
  return except.length ? `${base}, except ${except.join(', ')}` : base;
}

function status(coupon: CouponRecord) {
  const now = Date.now();
  if (!coupon.enabled) return 'Disabled';
  if (coupon.endsAt && Date.parse(coupon.endsAt) <= now) return 'Expired';
  if (coupon.startsAt && Date.parse(coupon.startsAt) > now) return 'Scheduled';
  if (coupon.maximumUses !== null && coupon.uses >= coupon.maximumUses) return 'Limit reached';
  return 'Active';
}

/** What the form would save, in plain sentences. */
function Summary({ draft, categories }: { draft: CouponDraft; categories: CouponCategoryOption[] }) {
  const { value } = readCouponDraft({ ...draft, code: draft.code || 'PREVIEW', listed: false });
  if (!value) return <p className="m-0 text-sm text-mute">Complete the discount and rules to see a summary.</p>;
  const names = (rule: CouponDraft['categories']) => selectedCategories(rule, categories).map(item => item.label);
  const discount = value.discount.type === 'percent'
    ? `${value.discount.basisPoints / 100}% off${value.discount.capMinor === null ? '' : `, up to ${aed(value.discount.capMinor)}`}`
    : `${aed(value.discount.amountMinor)} off`;
  const target = draft.scope === 'all' ? 'all qualifying products' : draft.scope === 'products' ? count(draft.productIds.length, 'chosen product') : `products in ${names(draft.categories).join(', ')}`;
  const except = [
    draft.excludeSaleItems ? 'products already on offer' : '',
    draft.excludedProductIds.length ? count(draft.excludedProductIds.length, 'excluded product') : '',
    names(draft.excludedCategories).length ? `anything in ${names(draft.excludedCategories).join(', ')}` : '',
  ].filter(Boolean);
  const limits = [value.maximumUses === null ? 'no total limit' : `${count(value.maximumUses, 'use')} in total`,
    value.perCustomerLimit === null ? 'no limit per customer' : `${count(value.perCustomerLimit, 'use')} per customer`].join(', ');
  const period = !value.startsAt && !value.endsAt ? 'No start or end date.' : [value.startsAt ? `From ${when(value.startsAt)}` : '', value.endsAt ? `${value.startsAt ? 'until' : 'Until'} ${when(value.endsAt)}` : ''].filter(Boolean).join(' ') + ' (UAE time).';
  return <ul className="m-0 grid list-none gap-1 p-0 text-sm text-ink wrap-anywhere">
    <li><strong>{discount}</strong> {target}.</li>
    <li>{except.length ? `Not on ${except.join('; ')}.` : 'No exclusions.'} Medicines and unreviewed products never qualify.</li>
    <li>For signed-in retail customers. Guests and wholesale orders cannot use it.</li>
    <li>{value.minimumMinor ? `Qualifying items must total at least ${aed(value.minimumMinor)}.` : 'No minimum spend.'} {limits.charAt(0).toUpperCase() + limits.slice(1)}.</li>
    <li>{period} {draft.enabled ? '' : 'Disabled: customers cannot use it until you enable it.'}</li>
    {value.discount.type === 'fixed' && value.minimumMinor < value.discount.amountMinor ? <li className="font-medium">Check: the discount is larger than the minimum spend, so qualifying items can become free.</li> : null}
  </ul>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="m-0 grid min-w-0 gap-4 border-0 border-t border-line p-0 pt-4 sm:col-span-2 sm:grid-cols-2">
    <legend className="float-left mb-0 w-full text-sm font-semibold text-ink sm:col-span-2">{title}</legend>
    {children}
  </fieldset>;
}

export function CouponManager() {
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [editing, setEditing] = useState<CouponRecord | null>(null);
  const [draft, setDraft] = useState<CouponDraft>(() => couponDraft(null));
  const [errors, setErrors] = useState<CouponErrors>({});
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [issue, setIssue] = useState('');
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState(0);
  const [formVersion, setFormVersion] = useState(0);
  const [categories, setCategories] = useState<CouponCategoryOption[]>([]);
  const { ask, dialog } = useConfirm();

  useEffect(() => {
    let active = true;
    void fetch('/api/growth/admin/category-tree').then(response => response.ok ? response.json() : null)
      .then(body => { const parsed = couponCategoryTreeSchema.safeParse(body?.data); if (active && parsed.success) setCategories(parsed.data.items); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void list().then(page => {
      if (active) { setCoupons(page.items); setNext(page.next); }
    }).catch(() => { if (active) setIssue('Could not load coupons. Try Reload.'); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [version]);

  function open(coupon: CouponRecord | null, values = couponDraft(coupon)) {
    setEditing(coupon);
    setDraft(values);
    setErrors({}); setIssue(''); setMessage('');
    setFormVersion(value => value + 1);
  }
  function set<K extends keyof CouponDraft>(key: K, value: CouponDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
    setErrors({}); setIssue(''); setMessage('');
  }

  async function loadMore() {
    if (!next) return;
    setBusy(true);
    setIssue('');
    try {
      const page = await list(next);
      setCoupons(items => [...items, ...page.items.filter(item => !items.some(existing => existing.code === item.code))]);
      setNext(page.next);
    } catch { setIssue('Could not load more coupons. Try again.'); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setIssue(''); setMessage('');
    const read = readCouponDraft(draft);
    setErrors(read.errors);
    if (!read.value) { setIssue(Object.values(read.errors).join(' ')); return; }
    setBusy(true);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify(read.value) });
      if (response.status === 409) { setIssue(editing ? 'This coupon was edited or deleted elsewhere. Reload before editing again.' : 'That code is already taken. Deleted coupons keep their codes.'); return; }
      if (!response.ok) throw new Error('Save failed');
      const saved = couponRecordSchema.parse((await response.json()).data);
      setCoupons(items => [...items.filter(item => item.code !== saved.code), saved].sort((a, b) => a.code < b.code ? -1 : 1));
      open(saved);
      setMessage(`Saved ${saved.code}.`);
    } catch { setIssue('Could not save the coupon. Check your connection and try again.'); }
    finally { setBusy(false); }
  }

  async function remove(coupon: CouponRecord) {
    if (busy || !(await ask(`Customers can no longer use ${coupon.code}. Orders already placed keep their discount. This cannot be undone, and the code cannot be used again.`, { action: 'Delete coupon', danger: true }))) return;
    setBusy(true); setIssue(''); setMessage('');
    try {
      const response = await fetch('/api/growth/admin/coupon-delete', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify({ code: coupon.code, revision: coupon.revision }) });
      if (response.status === 409) { setIssue('This coupon was edited or deleted elsewhere. Reload before deleting it.'); return; }
      if (!response.ok) throw new Error('Delete failed');
      setCoupons(items => items.filter(item => item.code !== coupon.code));
      open(null);
      setMessage(`Deleted ${coupon.code}.`);
    } catch { setIssue('Could not delete the coupon. Check your connection and try again.'); }
    finally { setBusy(false); }
  }

  const input = (key: 'code' | 'amount' | 'cap' | 'minimum' | 'limit' | 'perCustomer' | 'end' | 'title' | 'start', label: string, props: React.InputHTMLAttributes<HTMLInputElement>, help?: string, wide = false) => {
    const error = key === 'start' ? undefined : errors[key];
    return <div className={`grid min-w-0 content-start gap-1.5 ${wide ? 'sm:col-span-2' : ''}`}>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-ink">{label}
        <input className={inputClass} value={draft[key]} onChange={event => set(key, event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `coupon-${key}-error` : undefined} {...props} />
      </label>
      {error ? <p id={`coupon-${key}-error`} className="m-0 text-xs font-medium text-bad">{error}</p> : help ? <p className="m-0 text-xs text-mute">{help}</p> : null}
    </div>;
  };
  const toggle = (key: 'enabled' | 'listed' | 'excludeSaleItems', label: string) =>
    <label className={check}><input type="checkbox" className="size-4 shrink-0" checked={draft[key]} onChange={event => set(key, event.target.checked)} />{label}</label>;
  const needle = search.trim().toLowerCase();
  const shown = needle ? coupons.filter(coupon => `${coupon.code} ${coupon.title} ${status(coupon)}`.toLowerCase().includes(needle)) : coupons;
  const oldCategoryRule = editing?.scope.type === 'categories' && !editing.scope.allPlaces && draft.scope === 'categories';

  return <section className="my-6 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
    <div className="min-w-0 rounded-xl bg-surface p-4 shadow-card sm:p-5">
      <h2 className="mb-3 text-base font-semibold text-ink">Coupon codes</h2>
      <p className="mb-4 max-w-prose text-sm leading-relaxed text-mute">Discounts for signed-in retail customers on reviewed general-sale products. One coupon or reward voucher per order.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy} onClick={() => open(null)}>Create coupon</button>
        <button type="button" className={secondary} disabled={busy} onClick={() => { setBusy(true); open(null); setVersion(value => value + 1); }}>Reload</button>
      </div>
      {coupons.length > 5 ? <input className={`${inputClass} mb-3`} type="search" aria-label="Find a coupon" placeholder="Find by code, title or status" value={search} onChange={event => setSearch(event.target.value)} /> : null}
      <ul className="m-0 list-none space-y-2 p-0">
        {shown.map(coupon => <li key={coupon.code}>
          <button type="button" className="flex min-h-11 w-full cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-soft px-3 py-2 text-start text-sm text-ink aria-pressed:bg-fill" aria-pressed={editing?.code === coupon.code} disabled={busy} onClick={() => open(coupon)}>
            <span className="min-w-0 font-semibold wrap-anywhere">{coupon.code}</span>
            <span className="text-xs tabular-nums text-mute">{status(coupon)} · {coupon.uses}{coupon.maximumUses !== null ? ` / ${coupon.maximumUses}` : ''} used</span>
            <span className="basis-full text-xs text-mute">{coupon.title ? `${coupon.title} · ` : ''}{scopeSummary(coupon)}{coupon.listed ? ' · Shown in offers' : ''}</span>
          </button>
        </li>)}
      </ul>
      {coupons.length > 0 && <p className="mt-3 text-xs text-mute">{count(coupons.length, 'coupon')} {next ? 'shown' : 'total'}</p>}
      {!busy && coupons.length === 0 && <p className="mb-4 max-w-prose text-sm leading-relaxed text-mute">No coupons yet.</p>}
      {coupons.length > 0 && !shown.length ? <p className="text-sm text-mute">No coupon matches. Load more to search older codes.</p> : null}
      {next && <button className={`mt-3 ${secondary}`} type="button" disabled={busy} onClick={() => void loadMore()}>Load more</button>}
    </div>
    <form key={formVersion} onSubmit={submit} noValidate aria-label={editing ? `Edit ${editing.code}` : 'New coupon'} className="min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-base font-semibold text-ink">{editing ? `Edit ${editing.code}` : 'New coupon'}</h3>
        {editing ? <button type="button" className={secondary} disabled={busy} onClick={() => open(null, { ...couponDraft(editing), code: '', revision: 0, enabled: false })}>Duplicate</button> : null}
      </div>
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2">
        {input('code', 'Code', { disabled: !!editing, maxLength: 32, placeholder: 'WELCOME10', autoCapitalize: 'characters', autoComplete: 'off', spellCheck: false })}
        <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium text-ink">Discount type
          <select className={selectClass} value={draft.type} onChange={event => { set('type', event.target.value === 'fixed' ? 'fixed' : 'percent'); set('amount', ''); }}><option value="percent">Percentage</option><option value="fixed">Fixed amount</option></select>
        </label>
        {input('amount', draft.type === 'percent' ? 'Discount (%)' : 'Discount (AED)', { inputMode: 'decimal' })}
        {draft.type === 'percent' ? input('cap', 'Maximum discount (AED)', { inputMode: 'decimal', placeholder: 'No cap' }) : null}

        <Section title="Which products">
          <div className="flex flex-wrap gap-2 sm:col-span-2" role="radiogroup" aria-label="Applies to">
            {([['all', 'All eligible products'], ['categories', 'Selected categories'], ['products', 'Selected products']] as const).map(([option, label]) =>
              <label key={option} className="flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-sm"><input type="radio" name="scope" checked={draft.scope === option} onChange={() => set('scope', option)} />{label}</label>)}
          </div>
          {draft.scope === 'categories' ? <div className="min-w-0 sm:col-span-2">
            <CouponCategoryPicker label="Included categories" hint="Tick what gets the discount, or select all and untick what should not. A product counts if it is listed there, including as an extra place; one listed in a left-out place gets no discount." options={categories} value={draft.categories} excluded={draft.excludedCategories}
              onChange={(value, excluded) => { set('categories', value); set('excludedCategories', excluded); }} />
            {oldCategoryRule ? <p className="mt-2 mb-0 rounded-lg bg-soft p-3 text-xs text-ink">This coupon was saved matching each product’s main place only. Saving it now also counts products listed there as an extra place.</p> : null}
          </div> : null}
          {draft.scope === 'products' ? <GrowthProductPicker ids={draft.productIds} onChange={ids => set('productIds', ids)} limit={200} ordering={false} label="Included products" hint="Search by name or brand. Up to 200. Only reviewed general-sale products qualify." /> : null}
          {errors.scope ? <p role="alert" className="m-0 text-xs font-medium text-bad sm:col-span-2">{errors.scope}</p> : null}
        </Section>

        <Section title="Exclusions">
          {toggle('excludeSaleItems', 'Don’t apply to products already on offer')}
          <p className="-mt-3 mb-0 text-xs text-mute sm:col-span-2">Exclusions always win over the choices above.</p>
          <details className="group min-w-0 sm:col-span-2" open={(editing && categoryCount(editing.exclude) > 0) || undefined}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">Exclude categories ({categoryCount(draft.excludedCategories)})<ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-mute group-open:rotate-180" /></summary>
            <CouponCategoryPicker label="Excluded categories" hint="Any product listed there, in any place, gets no discount." options={categories} value={draft.excludedCategories} onChange={value => set('excludedCategories', value)} />
          </details>
          <details className="group min-w-0 sm:col-span-2" open={(editing && editing.exclude.productIds.length > 0) || undefined}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">Exclude products ({draft.excludedProductIds.length})<ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-mute group-open:rotate-180" /></summary>
            <div className="grid"><GrowthProductPicker ids={draft.excludedProductIds} onChange={ids => set('excludedProductIds', ids)} limit={200} ordering={false} label="Excluded products" hint="These products get no discount. Up to 200." /></div>
          </details>
        </Section>

        <Section title="Limits and dates">
          {input('minimum', 'Minimum eligible spend (AED)', { inputMode: 'decimal' }, 'Counts qualifying items only.')}
          {input('limit', 'Total usage limit', { inputMode: 'numeric', placeholder: 'Unlimited' })}
          {input('perCustomer', 'Uses per customer', { inputMode: 'numeric', placeholder: 'Unlimited' }, 'Counted per signed-in account. Cancelled orders give the use back.')}
          <div className="hidden sm:block" />
          {input('start', 'Starts (UAE time)', { type: 'datetime-local' })}
          {input('end', 'Ends (UAE time)', { type: 'datetime-local' })}
        </Section>

        <Section title="What customers see">
          {input('title', 'Customer-facing title', { maxLength: 80, placeholder: 'e.g. 15% off skincare' }, 'Shown in the cart’s offers list.', true)}
          <label className="grid gap-1.5 text-sm font-medium text-ink sm:col-span-2">Description and terms<textarea className={`${inputClass} h-auto py-2`} maxLength={400} rows={3} value={draft.description} onChange={event => set('description', event.target.value)} placeholder="e.g. Valid on skincare products. One use per customer." /><span className="text-xs font-normal text-mute">Minimum spend, end date and offer-item rules are listed for customers automatically.</span></label>
          {toggle('listed', 'Show in the customer offers list (cart “View offers”)')}
        </Section>

        <div className="rounded-xl bg-soft p-4 sm:col-span-2" role="group" aria-label="Summary">
          <h4 className="mt-0 mb-2 text-sm font-semibold text-ink">Summary</h4>
          <Summary draft={draft} categories={categories} />
        </div>
        {toggle('enabled', 'Enable coupon')}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
          <button type="submit" className={primary}>Save coupon</button>
          {editing ? <button type="button" className={buttonVariants({ variant: 'danger', size: 'lg' })} onClick={() => void remove(editing)}>Delete coupon</button> : null}
        </div>
      </fieldset>
      {issue && <p role="alert" className="mt-3 mb-0 text-sm font-medium text-bad">{issue}</p>}
      {message && <p role="status" className="mt-3 mb-0 text-sm">{message}</p>}
    </form>
    {dialog}
  </section>;
}
