'use client';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { commercePolicySchema, deliveryEmirates, rakDeliveryAreas, type CommercePolicy, type FreeRadius } from '@almina/contracts';
import { inputClass, selectClass } from './shadcn/styles';
import { Card, buttonVariants } from './ui';

const RAK = 'Ras al-Khaimah';
const aed = (minor: number) => `AED ${(minor / 100).toFixed(2)}`;
const toMinor = (text: string) => { const value = Number(text); return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : 0; };
const money = (minor: number | undefined) => minor === undefined ? '' : String(minor / 100);
type Rule = CommercePolicy['delivery'][number];
type AreaRule = NonNullable<CommercePolicy['areaFees']>[number];
// The seeded policy also lists "<Emirate> Emirate" spellings so customers who type them are matched. They share the fee of the plain name,
// so they are shown as one row and changed together.
const aliasOf = (name: string, rules: Rule[]) => name.endsWith(' Emirate') && rules.some(rule => rule.emirate === name.slice(0, -' Emirate'.length));
const areaName = (id: string) => rakDeliveryAreas.find(area => area.id === id)?.name ?? id;

/**
 * Every delivery charge in one place: the fee per emirate, a different fee for named Ras al-Khaimah places, the order
 * value that makes delivery free, and the minimum order. The same published policy is read by the quote and by checkout,
 * so what is shown to the customer is what is charged. A change only affects new quotes; reviewed quotes are refreshed.
 */
export function DeliveryFees({ freeRadius }: { freeRadius: FreeRadius }) {
  const [saved, setSaved] = useState<CommercePolicy | null>(null), [policy, setPolicy] = useState<CommercePolicy | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [filter, setFilter] = useState('');
  async function load() {
    try {
      const response = await fetch('/api/growth/admin/delivery', { cache: 'no-store' });
      if (!response.ok) throw new Error('Delivery fees could not be loaded.');
      const value = commercePolicySchema.parse((await response.json()).data);
      setSaved(value); setPolicy(value); setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  useEffect(() => { queueMicrotask(() => void load()); }, []);
  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(policy), [saved, policy]);
  if (!policy) return <Card title="Delivery fees"><p role={error ? 'alert' : 'status'} className="m-0 text-sm">{error || 'Loading delivery fees…'}</p>{error ? <button type="button" className={buttonVariants({ variant: 'outline', size: 'sm' })} onClick={() => void load()}>Try again</button> : null}</Card>;
  const rak = policy.delivery.find(rule => rule.emirate === RAK), areaFees = policy.areaFees ?? [];
    const setArea = (areaId: string, patch: Partial<AreaRule>) => setPolicy({ ...policy, areaFees: areaFees.map(rule => rule.areaId === areaId ? { ...rule, ...patch } : rule) });
  const free = (text: string) => text.trim() === '' ? undefined : toMinor(text);
  const available = rakDeliveryAreas.filter(area => !areaFees.some(rule => rule.areaId === area.id) && area.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const unused = deliveryEmirates.filter(emirate => !policy.delivery.some(rule => rule.emirate === emirate));
  async function save() {
    if (!policy) return;
    setBusy(true);
    try {
      const body = { ...policy, ...(areaFees.length ? {} : { areaFees: undefined }) };
      const response = await fetch('/api/growth/admin/delivery', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify({ expectedVersion: saved!.version, policy: body }) });
      if (!response.ok) throw new Error(response.status === 409 ? 'Someone else changed these fees. Reload to see the latest, then try again.' : 'The fees could not be saved. Check the values and try again.');
      const value = commercePolicySchema.parse((await response.json()).data);
      setSaved(value); setPolicy(value); setError(''); toast.success('Delivery fees saved');
    } catch (failure) { setError((failure as Error).message); toast.error((failure as Error).message); } finally { setBusy(false); }
  }
  return <div className="grid gap-5">
    <Card title="How customers are charged" description="Checked in this order for every order. The first rule that applies sets the delivery fee.">
      <ol className="m-0 grid list-none gap-2 p-0 text-sm">
        <li className="rounded-lg border border-line p-3"><strong>1. Free delivery range</strong> — {freeRadius.enabled ? <>Ras al-Khaimah customers whose pin is within <strong>{freeRadius.radiusKm} km</strong> of {freeRadius.label || 'the centre point'} pay <strong>nothing</strong>. Change it under Order routing.</> : <>off. Turn it on under Order routing.</>}</li>
        <li className="rounded-lg border border-line p-3"><strong>2. A rate for the customer’s place</strong> — {areaFees.length ? <>{areaFees.length} Ras al-Khaimah {areaFees.length === 1 ? 'place has' : 'places have'} its own fee (below).</> : 'none set; add places below to charge different fees inside Ras al-Khaimah.'}</li>
        <li className="rounded-lg border border-line p-3"><strong>3. The emirate fee</strong> — {rak ? <>Ras al-Khaimah customers outside the free range pay <strong>{aed(rak.feeMinor)}</strong>{rak.freeAboveMinor !== undefined ? <>, free from {aed(rak.freeAboveMinor)}</> : null}.</> : 'Ras al-Khaimah is not in the table below, so its customers cannot check out.'}</li>
      </ol>
    </Card>
    <Card title="Fee by emirate" description="The base fee for each emirate you deliver to. Leave “Free delivery from” empty to always charge the fee. Amounts are in AED.">
      <div className="grid gap-3">{policy.delivery.filter(rule => !aliasOf(rule.emirate, policy.delivery)).map(rule => <div key={rule.emirate} className="grid items-end gap-3 rounded-lg border border-line p-4 md:grid-cols-[1fr_1fr_1fr_auto]">
        <p className="m-0 text-sm font-semibold">{rule.emirate}{rule.emirate === RAK ? <span className="ms-2 text-xs font-normal text-mute">outside the free range</span> : null}</p>
        <label className="grid gap-1 text-sm">Delivery fee (AED)<input aria-label={`Delivery fee, ${rule.emirate}`} className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" value={money(rule.feeMinor)} onChange={event => setPolicy({ ...policy, delivery: policy.delivery.map(item => item.emirate === rule.emirate || item.emirate === rule.emirate + ' Emirate' ? { ...item, feeMinor: toMinor(event.target.value) } : item) })} /></label>
        <label className="grid gap-1 text-sm">Free delivery from (AED)<input className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" placeholder="Never free" value={money(rule.freeAboveMinor)} onChange={event => { const next = free(event.target.value); const { freeAboveMinor: _drop, ...rest } = rule; void _drop; setPolicy({ ...policy, delivery: policy.delivery.map(item => item.emirate === rule.emirate || item.emirate === rule.emirate + ' Emirate' ? { emirate: item.emirate, feeMinor: item.feeMinor, ...(next === undefined ? {} : { freeAboveMinor: next }) } : item) }); void rest; }} /></label>
        <button type="button" className={buttonVariants({ variant: 'ghost', size: 'sm' })} disabled={policy.delivery.filter(item => !aliasOf(item.emirate, policy.delivery)).length < 2} aria-label={`Stop delivering to ${rule.emirate}`} onClick={() => setPolicy({ ...policy, delivery: policy.delivery.filter(item => item.emirate !== rule.emirate && item.emirate !== rule.emirate + ' Emirate') })}>Remove</button>
      </div>)}</div>
      {unused.length ? <label className="mt-4 grid max-w-xs gap-1 text-sm">Deliver to another emirate<select className={selectClass} value="" onChange={event => { if (event.target.value) setPolicy({ ...policy, delivery: [...policy.delivery, { emirate: event.target.value, feeMinor: Math.max(...policy.delivery.map(rule => rule.feeMinor)) }] }); }}><option value="">Add an emirate…</option>{unused.map(emirate => <option key={emirate} value={emirate}>{emirate}</option>)}</select></label> : null}
    </Card>
    <Card title="Fee by place in Ras al-Khaimah" description="Optional. Give a named place its own fee instead of the Ras al-Khaimah fee. Customers are matched by the area on their address; anyone we cannot match pays the emirate fee. “Free delivery from” left empty uses the emirate’s.">
      {areaFees.length ? <div className="grid gap-2">{areaFees.map(rule => <div key={rule.areaId} className="grid items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1fr_9rem_9rem_auto]">
        <p className="m-0 text-sm font-semibold">{areaName(rule.areaId)}</p>
        <label className="grid gap-1 text-[13px]">Fee (AED)<input className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" value={money(rule.feeMinor)} onChange={event => setArea(rule.areaId, { feeMinor: toMinor(event.target.value) })} /></label>
        <label className="grid gap-1 text-[13px]">Free from (AED)<input className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" placeholder={rak?.freeAboveMinor === undefined ? 'Never free' : `${rak.freeAboveMinor / 100} (emirate)`} value={money(rule.freeAboveMinor)} onChange={event => { const next = free(event.target.value); const { freeAboveMinor: _drop, ...rest } = rule; void _drop; setPolicy({ ...policy, areaFees: areaFees.map(item => item.areaId === rule.areaId ? { ...rest, ...(next === undefined ? {} : { freeAboveMinor: next }) } : item) }); }} /></label>
        <button type="button" className={buttonVariants({ variant: 'ghost', size: 'sm' })} aria-label={`Remove the rate for ${areaName(rule.areaId)}`} onClick={() => setPolicy({ ...policy, areaFees: areaFees.filter(item => item.areaId !== rule.areaId) })}>Remove</button>
      </div>)}</div> : <p className="m-0 text-sm text-mute">No place has its own fee yet.</p>}
      <div className="mt-4 grid max-w-md gap-2"><label className="grid gap-1 text-sm">Add a place<input className={inputClass} type="search" placeholder="Search places" value={filter} onChange={event => setFilter(event.target.value)} /></label>
        {filter.trim() ? <ul className="m-0 grid max-h-56 list-none gap-1 overflow-auto p-0">{available.slice(0, 30).map(area => <li key={area.id}><button type="button" className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-start text-sm" onClick={() => { setPolicy({ ...policy, areaFees: [...areaFees, { areaId: area.id, feeMinor: rak?.feeMinor ?? 0 }] }); setFilter(''); }}>{area.name}</button></li>)}{available.length ? null : <li className="text-sm text-mute">No matching place left.</li>}</ul> : null}</div>
    </Card>
    <Card title="Minimum order" description="Orders below this subtotal cannot be placed. Use 0 for no minimum.">
      <label className="grid max-w-xs gap-1 text-sm">Minimum order (AED)<input className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" value={money(policy.minimumOrderMinor)} onChange={event => setPolicy({ ...policy, minimumOrderMinor: toMinor(event.target.value) })} /></label>
    </Card>
    <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
      <p role="status" className="m-0 text-sm">{error ? <span className="text-error">{error}</span> : dirty ? 'You have unsaved changes. New orders use them as soon as you save.' : 'Saved. Every change is kept in the fee history.'}</p>
      <div className="flex gap-2"><button type="button" className={buttonVariants({ variant: 'outline' })} disabled={!dirty || busy} onClick={() => { setPolicy(saved); setError(''); }}>Discard</button><button type="button" className={buttonVariants({ variant: 'default' })} disabled={!dirty || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save delivery fees'}</button></div>
    </div>
  </div>;
}
