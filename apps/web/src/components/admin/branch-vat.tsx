'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { taxIssuersSchema, taxIssuerSchema, type TaxIssuer, type TaxIssuers } from '@almina/contracts';
import { inputClass } from './shadcn/styles';
import { adminRequest } from './controls';
import { Card, buttonVariants } from './ui';

const empty: TaxIssuer = { legalName: '', address: '', trn: '' };
const filled = (value: TaxIssuer) => Boolean(value.legalName.trim() || value.address.trim() || value.trn.trim());

function IssuerFields({ value, onChange, idPrefix }: { value: TaxIssuer; onChange: (value: TaxIssuer) => void; idPrefix: string }) {
  return <div className="grid gap-4 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-[13px] [&_label]:font-medium">
    <label htmlFor={idPrefix + '-name'}>Legal name (as on the VAT certificate)<input id={idPrefix + '-name'} className={inputClass} maxLength={200} value={value.legalName} onChange={event => onChange({ ...value, legalName: event.target.value })} /></label>
    <label htmlFor={idPrefix + '-address'}>Registered address<input id={idPrefix + '-address'} className={inputClass} maxLength={500} value={value.address} onChange={event => onChange({ ...value, address: event.target.value })} /></label>
    <label htmlFor={idPrefix + '-trn'}>TRN (15 digits)<input id={idPrefix + '-trn'} className={inputClass} inputMode="numeric" autoComplete="off" maxLength={15} pattern="\d{15}" value={value.trn} onChange={event => onChange({ ...value, trn: event.target.value.replace(/\D/g, '') })} /></label>
  </div>;
}

/** The VAT registration printed on this branch's till bills. Website tax invoices name it, so it must match the POS. */
export function BranchVat({ branchId }: { branchId: string }) {
  const [saved, setSaved] = useState<TaxIssuers | null>(null), [failed, setFailed] = useState(false);
  const [own, setOwn] = useState<TaxIssuer>(empty), [fallback, setFallback] = useState<TaxIssuer>(empty);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  function load(value: TaxIssuers) {
    setSaved(value);
    const row = value.branches.find(branch => branch.branchId === branchId);
    setOwn(row ? { legalName: row.legalName, address: row.address, trn: row.trn } : empty);
    setFallback(value.defaultIssuer ?? empty);
  }
  useEffect(() => {
    let active = true;
    adminRequest('tax-issuers').then(value => { if (active) load(taxIssuersSchema.parse(value)); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!saved) return;
    setError('');
    const ownValue = filled(own) ? taxIssuerSchema.safeParse(own) : null, fallbackValue = filled(fallback) ? taxIssuerSchema.safeParse(fallback) : null;
    if (ownValue && !ownValue.success || fallbackValue && !fallbackValue.success) { setError('Fill in the legal name, the registered address and a 15-digit TRN, or leave all three empty.'); return; }
    const branches = saved.branches.filter(branch => branch.branchId !== branchId);
    if (ownValue?.success) branches.push({ ...ownValue.data, branchId });
    setBusy(true);
    try {
      load(taxIssuersSchema.parse(await adminRequest('tax-issuers', 'PUT', { revision: saved.revision, defaultIssuer: fallbackValue?.success ? fallbackValue.data : null, branches })));
      toast.success('VAT details saved. New invoices use them; invoices already issued keep their details.');
    } catch {
      setError('Could not save. Someone may have changed these details at the same time. Reload the page and try again.');
    } finally { setBusy(false); }
  }

  return <Card title="VAT details for tax invoices" description="Printed on website tax invoices for orders this branch dispatches. Use exactly what the branch till prints on its tax invoices.">
    {failed ? <p role="alert" className="m-0 text-[13px] text-bad">VAT details could not load. Reload the page to try again.</p>
      : !saved ? <p role="status" className="m-0 text-[13px] text-mute">Loading…</p>
        : <form onSubmit={save}><fieldset className="m-0 min-w-0 border-0 p-0" disabled={busy}>
          <IssuerFields value={own} onChange={setOwn} idPrefix={'vat-' + branchId} />
          <details className="mt-4"><summary className="cursor-pointer text-[13px] font-medium">Default VAT details (all branches)</summary>
            <p className="m-0 mb-3 mt-2 text-xs leading-5 text-mute">Used only for a branch with no details of its own, or an order that belongs to no branch. Leave empty if every branch has its own registration.</p>
            <IssuerFields value={fallback} onChange={setFallback} idPrefix={'vat-default-' + branchId} />
          </details>
          <p className="m-0 mt-3 text-xs leading-5 text-mute">Customers can open an invoice once an order is dispatched. Until an order&rsquo;s branch has VAT details, its invoice shows as not ready.</p>
          {error ? <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-4 py-3 text-[13px] font-medium text-bad">{error}</p> : null}
          <div className="mt-5 flex justify-end border-t border-line pt-4"><button className={buttonVariants({ variant: 'default' })} disabled={busy}>Save VAT details</button></div>
        </fieldset></form>}
  </Card>;
}
