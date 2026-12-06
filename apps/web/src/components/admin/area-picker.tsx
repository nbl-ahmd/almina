'use client';
import { useMemo, useState } from 'react';
import { rakDeliveryAreas } from '@almina/contracts';
import { inputClass } from './shadcn/styles';
import { buttonVariants } from './ui';

export const areaName = (id: string) => rakDeliveryAreas.find(area => area.id === id)?.name ?? id;

/**
 * Searchable multi-select of delivery areas for one branch. An area belongs to at most one branch, so areas owned by
 * another branch are shown disabled with the owner's name. Choosing areas only decides which branch receives an order.
 */
export function AreaPicker({ branchId, branchName, value, onChange, others, disabled }: { branchId: string; branchName: string; value: string[]; onChange: (ids: string[]) => void; others: { id: string; name: string; areaIds: string[] }[]; disabled?: boolean }) {
  const [filter, setFilter] = useState('');
  const owner = useMemo(() => new Map(others.filter(row => row.id !== branchId).flatMap(row => row.areaIds.map(id => [id, row.name] as const))), [others, branchId]);
  const shown = rakDeliveryAreas.filter(area => area.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter(item => item !== id) : [...value, id]);
  return <fieldset className="m-0 min-w-0 border-0 p-0" disabled={disabled}>
    <legend className="sr-only">Areas for {branchName}</legend>
    <input className={inputClass} type="search" placeholder="Search areas" aria-label="Search areas" value={filter} onChange={event => setFilter(event.target.value)} />
    <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" className={buttonVariants({ variant: 'ghost', size: 'sm' })} onClick={() => onChange([...new Set([...value, ...shown.filter(area => !owner.has(area.id)).map(area => area.id)])])}>Add all unassigned shown</button><button type="button" className={buttonVariants({ variant: 'ghost', size: 'sm' })} disabled={!value.length} onClick={() => onChange([])}>Clear</button><span className="ml-auto text-xs text-mute" role="status">{value.length} selected</span></div>
    <ul className="m-0 mt-3 grid max-h-72 list-none gap-1 overflow-auto p-0 sm:grid-cols-2">{shown.length ? shown.map(area => { const taken = owner.get(area.id); return <li key={area.id}><label className={`flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-[13px] ${taken ? 'text-mute' : 'hover:bg-fill'}`}><input type="checkbox" checked={value.includes(area.id)} disabled={!!taken} onChange={() => toggle(area.id)} /><span className="min-w-0 flex-1 break-words">{area.name}</span>{taken ? <small className="text-xs">{taken}</small> : null}</label></li>; }) : <li className="text-[13px] text-mute">No area matches “{filter}”.</li>}</ul>
  </fieldset>;
}
