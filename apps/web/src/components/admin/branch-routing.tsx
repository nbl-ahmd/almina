'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { rakDeliveryAreas, defaultBranchPriority, type BranchWorkspace, type FreeRadius, type OrderRouting, type RoutingMode } from '@almina/contracts';
import { inputClass, selectClass } from './shadcn/styles';
import { useConfirm } from './confirm-dialog';
import { adminRequest } from './controls';
import { Badge, Card, buttonVariants, EmptyState } from './ui';
import { AreaPicker, areaName } from './area-picker';

type Branch = OrderRouting['branches'][number];
type Preview = { branchId: string | null; branchName: string; rule: string; reason: string; trace: string[]; areaLabel: string | null; distanceM?: number };
const modes: { id: RoutingMode; title: string; text: string }[] = [
  { id: 'area', title: 'By area', text: 'Each delivery area is given to one branch. Orders from any other area go to the default branch.' },
  { id: 'nearest', title: 'Nearest branch', text: 'The branch closest to the customer’s pin receives the order. Without a pin, the area rule and then the default branch apply.' },
  { id: 'all', title: 'All branches', text: 'Geo rules are off. Every active branch sees every order; the default branch is its owner for tracking.' },
  { id: 'legacy', title: 'Off', text: 'The previous behaviour: new orders go to administrators and any staff assigned by city.' },
];
const ruleLabel: Record<string, string> = { zone: 'Delivery zone', area: 'Area rule', nearest: 'Nearest branch', all: 'Shared with all branches', default: 'Default branch', priority: 'Fallback by priority', admin: 'Administrators', manual: 'Manual' };

/** Admin routing console: mode, default branch, priorities, service areas and an address tester. Area choices only decide routing; customers can still order from anywhere. */
export function BranchRoutingView({ data, onSaved, onOpenBranch }: { data: BranchWorkspace; onSaved: () => Promise<unknown>; onOpenBranch: (id: string) => void }) {
  const { ask, dialog } = useConfirm();
  const saved = data.routing;
  const [mode, setMode] = useState<RoutingMode>(saved.mode), [fallback, setFallback] = useState(saved.fallbackBranchId ?? ''), [branches, setBranches] = useState<Branch[]>(saved.branches);
  const [acceptOutside, setAcceptOutside] = useState(data.settings.acceptOutside), [busy, setBusy] = useState(false), [open, setOpen] = useState<string | null>(null), [free, setFree] = useState<FreeRadius>(data.settings.freeRadius);
  const logins = useMemo(() => new Map(data.logins.map(login => [login.branchId, login])), [data.logins]);
  const owner = useMemo(() => new Map(branches.flatMap(branch => branch.areaIds.map(id => [id, branch] as const))), [branches]);
  const status = (branch: Branch) => { const login = logins.get(branch.id); return branch.enabled === false ? { tone: 'warning' as const, label: 'Paused' } : !login || login.disabled ? { tone: 'danger' as const, label: 'No active login' } : { tone: 'success' as const, label: 'Ready' }; };
  const ready = branches.filter(branch => status(branch).label === 'Ready');
  const defaultBranch = branches.find(branch => branch.id === fallback);
  const dirty = mode !== saved.mode || fallback !== (saved.fallbackBranchId ?? '') || acceptOutside !== data.settings.acceptOutside || JSON.stringify(free) !== JSON.stringify(data.settings.freeRadius) || JSON.stringify(branches) !== JSON.stringify(saved.branches);
  const needsDefault = mode === 'area' || mode === 'nearest';
  const warnings = [
    needsDefault && !fallback ? 'Choose a default branch. It receives every order that matches no rule.' : '',
    needsDefault && defaultBranch && status(defaultBranch).label !== 'Ready' ? `${defaultBranch.name} cannot receive orders (${status(defaultBranch).label.toLowerCase()}). Choose a ready default branch.` : '',
    needsDefault && data.legacyStaff > 0 && saved.mode !== 'area' && saved.mode !== 'nearest' ? `${data.legacyStaff} old staff login${data.legacyStaff === 1 ? '' : 's'} not attached to a branch. Each branch signs in with its own login, so disable these old logins (or attach them to a branch) before area or nearest routing can be turned on.` : '',
    mode !== 'legacy' && !ready.length ? 'No branch is ready. Orders would go to administrators only. Give a branch an active store login and enable it.' : '',
    mode === 'nearest' ? branches.filter(branch => status(branch).label === 'Ready' && !branch.location).map(branch => `${branch.name} has no map location, so nearest routing skips it.`).join('\n') : '',
    ...(mode === 'area' ? branches.filter(branch => status(branch).label !== 'Ready' && branch.areaIds.length).map(branch => `${branch.name} owns ${branch.areaIds.length} area${branch.areaIds.length === 1 ? '' : 's'} but cannot receive orders; they go to the default branch.`) : []),
  ].flatMap(text => text.split('\n')).filter(Boolean);
  const unassigned = rakDeliveryAreas.filter(area => !owner.has(area.id)).length;
  function patch(id: string, change: Partial<Branch>) { setBranches(rows => rows.map(row => row.id === id ? { ...row, ...change } : row)); }
  async function save() {
    if (needsDefault && !defaultBranch) { toast.error('Choose a default branch first.'); return; }
    if (mode !== saved.mode && !await ask(`Switch order routing to “${modes.find(row => row.id === mode)?.title}”? New orders will be routed this way straight away. Orders already received keep their branch.`, { action: 'Switch routing' })) return;
    setBusy(true);
    try {
      if (acceptOutside !== data.settings.acceptOutside || JSON.stringify(free) !== JSON.stringify(data.settings.freeRadius)) await adminRequest('auth/delivery-settings', 'POST', { active: data.settings.active, revision: data.settings.revision, acceptOutside, freeRadius: free });
      if (mode !== saved.mode || fallback !== (saved.fallbackBranchId ?? '') || JSON.stringify(branches) !== JSON.stringify(saved.branches))
        await adminRequest('auth/order-routing', 'PUT', { revision: saved.revision, mode, branches, fallbackBranchId: fallback || null });
      await onSaved();
      toast.success('Routing saved. It applies to new orders only.');
    } catch (failure) { toast.error(failure instanceof Error ? failure.message : 'Could not save routing. Please try again.'); await onSaved().catch(() => undefined); }
    finally { setBusy(false); }
  }
  if (!saved.branches.length) return <Card title="Order routing" description="Decide which branch receives each order."><EmptyState title="Add a branch first">Create a branch and its store login on the Branches tab, then come back to choose how orders reach it.</EmptyState></Card>;
  return <div className="grid gap-5">{dialog}
    <Card title="How should new orders be routed?" description="Area choices only decide which branch receives an order. Customers can still order from anywhere, and administrators always see every order.">
      <div role="radiogroup" aria-label="Routing mode" className="grid gap-3 sm:grid-cols-2">{modes.map(item => <label key={item.id} className={`grid cursor-pointer gap-1 rounded-xl border p-4 text-left has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink ${mode === item.id ? 'border-ink bg-fill' : 'border-line bg-surface'}`}><span className="flex items-center gap-2 text-sm font-semibold"><input type="radio" name="routing-mode" checked={mode === item.id} onChange={() => setMode(item.id)} disabled={busy} />{item.title}{saved.mode === item.id ? <Badge>Current</Badge> : null}</span><span className="text-[13px] leading-5 text-mute">{item.text}</span></label>)}</div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-[13px] [&_label]:font-medium">
        <label>Default branch (fallback)<select className={selectClass} value={fallback} disabled={busy || mode === 'legacy'} onChange={event => setFallback(event.target.value)}><option value="">{needsDefault ? 'Choose a branch' : 'None'}</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}{status(branch).label === 'Ready' ? '' : ` — ${status(branch).label.toLowerCase()}`}</option>)}</select><span className="text-xs font-normal leading-5 text-mute">Receives orders that match no rule. If it cannot take orders, the highest-priority ready branch does; if none is ready, administrators.</span></label>
        {data.settings.active ? <label className="content-start"><span className="flex items-center gap-2"><input type="checkbox" checked={acceptOutside} disabled={busy} onChange={event => setAcceptOutside(event.target.checked)} />Accept orders from outside delivery zones</span><span className="text-xs font-normal leading-5 text-mute">Only matters while map-based delivery zones are on. Off: pins outside every zone are refused (current behaviour). On: they order at the storewide fee and are routed by the mode above.{data.settings.active ? '' : ' Zones are currently off, so this has no effect yet.'}</span></label> : null}
      </div>
      {data.legacyStaff > 0 && (mode === 'area' || mode === 'nearest') && saved.mode !== mode ? <p className="m-0 mt-4 text-[13px]"><Link className="underline underline-offset-4" href="/admin/users">Open Team &amp; access to disable the old staff logins</Link></p> : null}{warnings.length ? <ul role="status" className="m-0 mt-5 grid list-none gap-2 p-0">{warnings.map(text => <li key={text} className="rounded-lg bg-warn-soft px-4 py-3 text-[13px] font-medium text-warn">{text}</li>)}</ul> : null}
    </Card>
    <Card title="Free delivery" description="Orders whose delivery pin is inside this circle pay no delivery fee. Everyone else pays the normal fee. The total shown at checkout already reflects it.">
      <label className="flex min-h-11 items-center gap-2.5 text-[13px] font-medium"><input type="checkbox" checked={free.enabled} disabled={busy} onChange={event => setFree({ ...free, enabled: event.target.checked })} />Offer free delivery inside a radius</label>
      {free.enabled ? <div className="mt-4 grid gap-4 sm:grid-cols-2 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-[13px] [&_label]:font-medium">
        <label>Centre of the circle<select className={selectClass} value={branches.find(branch => branch.location && branch.location.latitude === free.latitude && branch.location.longitude === free.longitude)?.id ?? ''} disabled={busy} onChange={event => { const branch = branches.find(row => row.id === event.target.value); if (branch?.location) setFree({ ...free, latitude: branch.location.latitude, longitude: branch.location.longitude, label: branch.name }); }}><option value="">Custom point (enter coordinates)</option>{branches.filter(branch => branch.location).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <label>Radius (km)<input className={inputClass} type="number" min={0.5} max={200} step="0.5" inputMode="decimal" value={free.radiusKm} disabled={busy} onChange={event => { const value = Number(event.target.value); if (Number.isFinite(value)) setFree({ ...free, radiusKm: Math.min(200, Math.max(0.5, value)) }); }} /></label>
        <label>Latitude<input className={inputClass} type="number" min={-90} max={90} step="any" value={free.latitude} disabled={busy} onChange={event => { const value = Number(event.target.value); if (Number.isFinite(value) && value >= -90 && value <= 90) setFree({ ...free, latitude: value, label: '' }); }} /></label>
        <label>Longitude<input className={inputClass} type="number" min={-180} max={180} step="any" value={free.longitude} disabled={busy} onChange={event => { const value = Number(event.target.value); if (Number.isFinite(value) && value >= -180 && value <= 180) setFree({ ...free, longitude: value, label: '' }); }} /></label>
        <label className="sm:col-span-2">Applies to orders delivered in<input className={inputClass} value={free.emirate} maxLength={60} disabled={busy} onChange={event => setFree({ ...free, emirate: event.target.value })} /></label>
        <p className="m-0 text-xs leading-5 text-mute sm:col-span-2">Distance is a straight line from the centre to the customer’s pin. The customer must also have chosen this emirate, so a pin placed elsewhere cannot earn the offer. Customers who have not placed a pin pay the normal fee. Orders keep a note that delivery was free by radius.</p>
      </div> : null}
    </Card>
    <Card title="Branch priority and service areas" description={mode === 'area' ? `${unassigned} of ${rakDeliveryAreas.length} areas have no branch and go to the default branch.` : 'Lower priority numbers are preferred when branches tie or the default branch is unavailable.'}>
      <ul className="m-0 grid list-none gap-3 p-0">{branches.map(branch => { const state = status(branch), expanded = open === branch.id;
        return <li key={branch.id} className="rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center gap-3"><strong className="min-w-0 basis-full break-words text-[15px] sm:flex-1 sm:basis-0">{branch.name}{branch.id === fallback ? <span className="ml-2 align-middle"><Badge tone="brand">Default</Badge></span> : null}</strong><Badge tone={state.tone} dot>{state.label}</Badge>
            <label className="flex min-h-9 items-center gap-2 text-[13px] font-medium"><input type="checkbox" checked={branch.enabled !== false} disabled={busy} onChange={event => patch(branch.id, { enabled: event.target.checked })} />Receives new orders</label>
            <label className="flex items-center gap-2 whitespace-nowrap text-[13px] font-medium">Priority<input className={`${inputClass} w-20`} type="number" min={0} max={1000} inputMode="numeric" value={branch.priority ?? defaultBranchPriority} disabled={busy} aria-label={`${branch.name} priority`} onChange={event => { const value = Math.round(Number(event.target.value)); patch(branch.id, { priority: Number.isFinite(value) ? Math.min(1000, Math.max(0, value)) : defaultBranchPriority }); }} /></label></div>
          <p className="m-0 mt-2 text-[13px] text-mute">{branch.areaIds.length ? `${branch.areaIds.length} area${branch.areaIds.length === 1 ? '' : 's'}: ${branch.areaIds.slice(0, 4).map(areaName).join(', ')}${branch.areaIds.length > 4 ? ` and ${branch.areaIds.length - 4} more` : ''}` : 'No areas assigned.'}{state.label === 'No active login' ? <> <button type="button" className="inline-flex min-h-9 items-center bg-transparent p-0 text-[13px] underline underline-offset-4" onClick={() => onOpenBranch(branch.id)}>Set up its store login</button></> : null}</p>
          <button type="button" className={`${buttonVariants({ variant: 'outline' })} mt-3 max-sm:w-full`} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : branch.id)}>{expanded ? 'Hide areas' : 'Choose areas'}</button>
          {expanded ? <div className="mt-3"><AreaPicker branchId={branch.id} branchName={branch.name} value={branch.areaIds} others={branches} disabled={busy} onChange={ids => patch(branch.id, { areaIds: ids })} /></div> : null}
        </li>; })}</ul>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1"><span className="mr-auto text-[13px] text-mute" role="status">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span><button type="button" className={buttonVariants({ variant: 'outline' })} disabled={!dirty || busy} onClick={() => { setMode(saved.mode); setFallback(saved.fallbackBranchId ?? ''); setBranches(saved.branches); setAcceptOutside(data.settings.acceptOutside); setFree(data.settings.freeRadius); }}>Discard changes</button><button type="button" className={buttonVariants({ variant: 'default' })} disabled={!dirty || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save routing'}</button></div>
    </Card>
    <AddressTester disabled={dirty} />
  </div>;
}

function AddressTester({ disabled }: { disabled: boolean }) {
  const [areaId, setAreaId] = useState(''), [lat, setLat] = useState(''), [lng, setLng] = useState(''), [busy, setBusy] = useState(false), [result, setResult] = useState<Preview | null>(null);
  async function run(event: React.FormEvent) {
    event.preventDefault();
    const hasPin = lat.trim() !== '' || lng.trim() !== '';
    if (hasPin && (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) || lat.trim() === '' || lng.trim() === '' || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180)) { toast.error('Enter both a latitude (−90 to 90) and a longitude (−180 to 180), or leave both empty.'); return; }
    setBusy(true);
    try { setResult(await adminRequest('auth/order-routing/preview', 'POST', { areaId: areaId || null, ...(hasPin ? { coordinates: { latitude: Number(lat), longitude: Number(lng) } } : {}) }) as Preview); }
    catch (failure) { setResult(null); toast.error(failure instanceof Error ? failure.message : 'Could not test this address.'); }
    finally { setBusy(false); }
  }
  return <Card title="Test an address" description="See where an order would go with the saved settings. Nothing is created or changed.">
    <form onSubmit={run}><fieldset className="m-0 min-w-0 border-0 p-0" disabled={busy}><div className="grid gap-4 sm:grid-cols-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-[13px] [&_label]:font-medium">
      <label>Delivery area<select className={selectClass} value={areaId} onChange={event => setAreaId(event.target.value)}><option value="">Not in any listed area</option>{rakDeliveryAreas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
      <label>Latitude (optional)<input className={inputClass} inputMode="decimal" value={lat} onChange={event => setLat(event.target.value)} placeholder="25.7895" /></label>
      <label>Longitude (optional)<input className={inputClass} inputMode="decimal" value={lng} onChange={event => setLng(event.target.value)} placeholder="55.9432" /></label></div>
      <div className="mt-4 flex flex-wrap items-center gap-3"><button className={`${buttonVariants({ variant: 'outline' })} max-sm:min-h-11 max-sm:w-full`} disabled={busy}>{busy ? 'Testing…' : 'Test routing'}</button>{disabled ? <span className="text-[13px] text-mute">Save your changes first: the test uses saved settings.</span> : null}</div></fieldset></form>
    {result ? <div role="status" className="mt-4 rounded-xl bg-fill p-4 text-[13px] leading-5"><p className="m-0 text-[15px]"><strong>{result.branchName}</strong> <Badge>{ruleLabel[result.rule] ?? result.rule}</Badge></p><p className="m-0 mt-1">{result.reason}</p>{result.trace.length ? <p className="m-0 mt-2 text-xs text-mute">Steps: {result.trace.join(' → ')}</p> : null}</div> : null}
  </Card>;
}
