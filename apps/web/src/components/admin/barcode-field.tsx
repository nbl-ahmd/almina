'use client';
import { useId, useState } from 'react';
import { tradeGtin } from '@almina/contracts';
import { inputClass } from './shadcn/styles';

/** One barcode input for a new product. A manufacturer's barcode that is a valid GTIN is also saved as the product's GTIN (what Google
 *  Shopping reads). The shop's own codes, and numbers that fail the GTIN check, stay a barcode only: sending those as a GTIN would be
 *  refused by Google, so they are never copied across automatically. */
export function BarcodeField({ name, label, hint }: { name: string; label: string; hint?: string | undefined }) {
  const id = useId();
  const [value, setValue] = useState('');
  const [alsoGtin, setAlsoGtin] = useState(true);
  const code = value.trim();
  const valid = tradeGtin(code) !== null;
  const note = !code ? '' : valid ? '' : /^\d+$/.test(code)
    ? 'Saved as the shop\'s own barcode. It is not a valid manufacturer GTIN, so it is not sent to Google as one.' : 'Saved as the shop\'s own barcode. A manufacturer GTIN is 8, 12, 13 or 14 digits.';
  return <div className="grid gap-1.5 text-sm font-medium sm:col-span-2">
    <label htmlFor={id}>{label}</label>
    <input id={id} name={name} value={value} onChange={event => setValue(event.target.value)} inputMode="numeric" autoComplete="off" maxLength={500} spellCheck={false} className={inputClass + ' font-mono'} />
    {valid ? <label className="flex items-start gap-2 font-normal text-ink-2">
      <input type="checkbox" checked={alsoGtin} onChange={event => setAlsoGtin(event.target.checked)} className="mt-0.5 size-4" />
      <span>This is the manufacturer&apos;s barcode (a valid GTIN). Also save it as the product&apos;s GTIN.</span></label> : null}
    {note ? <p role="status" className="m-0 text-xs font-normal text-mute">{note}</p> : null}
    {!code && hint ? <p className="m-0 text-xs font-normal text-mute">{hint}</p> : null}
    {valid && alsoGtin ? <><input type="hidden" name="gtin" value={code} /><input type="hidden" name="identifierStatus" value="assigned" /></> : null}
  </div>;
}
