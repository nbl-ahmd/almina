'use client';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { decimalToMinor, grossFromNetMinor, minorToDecimal, vatBreakdown, type VatPolicy } from '@almina/contracts';
import { SwitchRow } from './kit';
import { inputClass } from './shadcn/styles';

/** The VAT part of the product editor. A product saves only a price and a yes/no `vat` flag; everything else here is worked
 *  out from the shop's VAT rule. The saved price is never rebuilt from its parts: it changes only when someone types in one
 *  of the two price fields. */
export type ProductVatSetup = { saved: boolean; isNew: boolean; policy: VatPolicy | null };
type VatState = ProductVatSetup & { on: boolean; change: (on: boolean) => void };

const VatContext = createContext<VatState | null>(null);
export const useProductVat = () => useContext(VatContext);
export const vatRate = (policy: VatPolicy) => `${policy.vatRateBps / 100}%`;
const aed = (minor: number) => `AED ${minorToDecimal(minor)}`;

export function ProductVatProvider({ saved, isNew, policy, children }: ProductVatSetup & { children: ReactNode }) {
  // Only an explicit choice is held here, so a refreshed product shows its saved value and an untouched switch sends nothing.
  const [choice, setChoice] = useState<boolean | null>(null);
  return <VatContext.Provider value={{ saved, isNew, policy, on: choice ?? saved, change: setChoice }}>{children}</VatContext.Provider>;
}

export function VatSwitch() {
  const vat = useProductVat();
  if (!vat) return null;
  const { on, saved, isNew, policy, change } = vat;
  const title = policy ? `VAT applies (${vatRate(policy)})` : 'VAT applies';
  const hint = !policy ? 'The VAT rate could not be loaded, so amounts are not shown.'
    : !on ? 'No VAT is recorded when this product is ordered.'
    : policy.vatMode === 'inclusive' ? 'The price includes VAT. Applies to retail and wholesale orders.'
    : 'VAT is added to the price at checkout. Applies to retail and wholesale orders.';
  return <div>
    {/* A saved product sends `vat` only when the switch was changed. */}
    {isNew || on !== saved ? <input type="hidden" name="vat" value={on ? 'true' : 'false'} /> : null}
    <SwitchRow checked={on} onCheckedChange={change} title={title} hint={hint} ariaLabel="VAT applies" />
  </div>;
}

function Money({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div className="grid min-w-0 content-start gap-1.5">
    <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
    <div className="flex items-center overflow-hidden rounded-lg border border-line-strong bg-surface focus-within:ring-2 focus-within:ring-ink/80 has-[output]:border-line has-[output]:bg-soft [&_input]:rounded-none [&_input]:border-0 [&_input]:bg-transparent [&_input]:ring-0 [&_input]:focus-visible:ring-0">
      <span className="shrink-0 whitespace-nowrap pl-3.5 text-[13px] text-mute" aria-hidden="true">AED</span>
      {children}
    </div>
  </div>;
}
const amountInput = `${inputClass} min-w-0 tabular-nums`;

/** The retail price, beside its price before VAT and the VAT amount while VAT applies. */
export function VatPriceFields({ saved }: { saved: string }) {
  const vat = useProductVat();
  const price = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [netDraft, setNetDraft] = useState<string | null>(null);
  const policy = vat?.policy ?? null, on = Boolean(vat?.on && policy), inclusive = policy?.vatMode !== 'exclusive';
  const minor = decimalToMinor(typed ?? saved);
  const parts = on && policy && minor !== null ? vatBreakdown(minor, policy) : null;
  function changeNet(value: string) {
    setNetDraft(value);
    const net = decimalToMinor(value);
    const gross = net === null || !policy ? null : grossFromNetMinor(net, policy.vatRateBps);
    // An empty or unfinished entry leaves the price as it was.
    if (gross === null || !price.current) return;
    price.current.value = minorToDecimal(gross);
    setTyped(price.current.value);
    // The offer builder reads the price field itself.
    price.current.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const priceLabel = !on ? 'Price (AED)' : inclusive ? 'Price incl. VAT (AED)' : 'Price before VAT (AED)';
  const priceField = <Money id="product-price" label={priceLabel}>
    <input ref={price} id="product-price" name="price" type="number" inputMode="decimal" min={0} step="0.01" required defaultValue={saved}
      aria-label={priceLabel} className={amountInput} onInput={event => { setTyped(event.currentTarget.value); setNetDraft(null); }} />
  </Money>;
  const amount = <Money id="product-vat-amount" label="VAT amount (AED)">
    <output id="product-vat-amount" htmlFor="product-price" className="flex h-9 items-center px-3 text-sm tabular-nums text-ink">{parts ? minorToDecimal(parts.vatMinor) : '—'}</output>
  </Money>;
  // Read left to right: price before VAT, plus VAT, makes the price with VAT. The price field keeps its place in the tree so
  // that turning VAT on or off never resets what was typed in it.
  return <div className="grid min-w-0 gap-1.5 sm:col-span-2">
    <div className={`grid gap-4 ${on ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      {on && inclusive ? <Money id="product-price-net" label="Price before VAT (AED)">
        <input id="product-price-net" type="number" inputMode="decimal" min={0} step="0.01" aria-label="Price before VAT (AED)" className={amountInput}
          value={netDraft ?? (parts ? minorToDecimal(parts.netMinor) : '')} onChange={event => changeNet(event.target.value)} onBlur={() => setNetDraft(null)} />
      </Money> : null}
      {on && inclusive ? amount : null}
      {priceField}
      {on && !inclusive ? amount : null}
      {on && !inclusive ? <Money id="product-price-gross" label="Price incl. VAT (AED)">
        <output id="product-price-gross" htmlFor="product-price" className="flex h-9 items-center px-3 text-sm tabular-nums text-ink">{parts ? minorToDecimal(parts.grossMinor) : '—'}</output>
      </Money> : null}
    </div>
    {on && inclusive ? <p className="m-0 text-xs text-mute">Type either price and the other figures follow. VAT is shown for one unit.</p> : null}
    {vat && !vat.isNew && vat.on !== vat.saved && minor !== null && policy && inclusive ? <p role="status" className="m-0 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
      {vat.on ? `Customers still pay ${aed(minor)}, now including VAT. To add VAT on top instead, enter ${minorToDecimal(minor)} as the price before VAT.`
        : `Customers still pay ${aed(minor)}, with no VAT recorded. Change the price if it should be lower.`}
    </p> : null}
  </div>;
}

/** What an offer price contains, shown under the offer builder. */
export function OfferVat({ saleMinor }: { saleMinor: number | null }) {
  const vat = useProductVat();
  if (!vat?.on || !vat.policy || saleMinor === null) return null;
  const parts = vatBreakdown(saleMinor, vat.policy);
  if (!parts) return null;
  return <p className="m-0 text-[13px] text-ink-2 tabular-nums" data-testid="offer-vat">
    {vat.policy.vatMode === 'inclusive' ? `Offer price includes ${aed(parts.vatMinor)} VAT · ${aed(parts.netMinor)} before VAT`
      : `VAT adds ${aed(parts.vatMinor)} · ${aed(parts.grossMinor)} including VAT`}
  </p>;
}
