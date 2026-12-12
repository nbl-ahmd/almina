'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { tradeGtin } from '@almina/contracts';
import type { CatalogueList } from '@almina/contracts';
import { inputClass } from './shadcn/styles';
import { adminRequest } from './controls';
import { useAdminPaths } from './paths';

/** One barcode input for a new product. A manufacturer's barcode that is a valid GTIN is also saved as the product's GTIN (what Google
 *  Shopping reads). The shop's own codes, and numbers that fail the GTIN check, stay a barcode only: sending those as a GTIN would be
 *  refused by Google, so they are never copied across automatically. */
export function BarcodeField({ name, label, hint }: { name: string; label: string; hint?: string | undefined }) {
  const id = useId();
  const [value, setValue] = useState('');
  const [alsoGtin, setAlsoGtin] = useState(true);
  const [found, setFound] = useState<{ code: string; id: string; name: string; productId: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { admin: adminHref } = useAdminPaths();
  const code = value.trim();
  // Asks whether another product already carries this barcode or GTIN, once typing pauses. The server checks again on save.
  useEffect(() => {
    if (code.length < 6) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (adminRequest(`products/catalogue?${new URLSearchParams({ codes: code, limit: '5' })}`) as Promise<CatalogueList>).then(list => {
        const match = list.items.find(item => item.barcode === code || item.gtin === code);
        if (!controller.signal.aborted) setFound(match ? { code, id: match._id, name: match.name, productId: match.productId } : null);
      }).catch(() => undefined);
    }, 500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [code]);
  // A result counts only for the exact value it was fetched for, so editing the number clears it at once.
  const taken = found && found.code === code ? found : null;
  useEffect(() => { input.current?.setCustomValidity(taken ? `Another product (${taken.productId}) already uses this barcode.` : ''); }, [taken]);
  const valid = tradeGtin(code) !== null;
  const note = !code ? '' : valid ? '' : /^\d+$/.test(code)
    ? 'Saved as the shop\'s own barcode. It is not a valid manufacturer GTIN, so it is not sent to Google as one.' : 'Saved as the shop\'s own barcode. A manufacturer GTIN is 8, 12, 13 or 14 digits.';
  return <div className="grid gap-1.5 text-sm font-medium sm:col-span-2">
    <label htmlFor={id}>{label}</label>
    <input ref={input} id={id} name={name} value={value} onChange={event => setValue(event.target.value)} inputMode="numeric" autoComplete="off" maxLength={500} spellCheck={false} className={inputClass + ' font-mono'} />
    {taken ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad">Another product already uses this barcode: {taken.name} ({taken.productId}). <a href={adminHref(`/admin/products/${taken.id}`)} target="_blank" rel="noreferrer" className="underline">Open it</a>. Check the number before saving.</p> : null}
    {valid ? <label className="flex items-start gap-2 font-normal text-ink-2">
      <input type="checkbox" checked={alsoGtin} onChange={event => setAlsoGtin(event.target.checked)} className="mt-0.5 size-4" />
      <span>This is the manufacturer&apos;s barcode (a valid GTIN). Also save it as the product&apos;s GTIN.</span></label> : null}
    {note ? <p role="status" className="m-0 text-xs font-normal text-mute">{note}</p> : null}
    {!code && hint ? <p className="m-0 text-xs font-normal text-mute">{hint}</p> : null}
    {valid && alsoGtin ? <><input type="hidden" name="gtin" value={code} /><input type="hidden" name="identifierStatus" value="assigned" /></> : null}
  </div>;
}
