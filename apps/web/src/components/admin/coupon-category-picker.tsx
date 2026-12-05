'use client';
import { useState } from 'react';
import { ChevronRightIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { CouponCategoryOption } from '@almina/contracts';
import { ancestors, categoryKeys, descendants, isChosen, noCategories, selectAllCategories, toggleCategory, type CategorySelection } from '../../lib/admin/coupon-categories';
import { buttonVariants, inputClass } from './shadcn/styles';

export type { CategorySelection };
const levels = { main: 'Main category', section: 'Section', subcategory: 'Subcategory' } as const;
const indents = { main: '', section: 'ps-3 sm:ps-6', subcategory: 'ps-6 sm:ps-12' } as const;

export function categoryPath(option: CouponCategoryOption, byId: ReadonlyMap<string, CouponCategoryOption>) {
  return [...ancestors(option, byId).reverse(), option].map(row => row.name).join(' › ');
}

/** Names of everything selected, for chips and the coupon summary. An id no longer in the tree stays visible. */
export function selectedCategories(value: CategorySelection, options: CouponCategoryOption[]) {
  const byId = new Map(options.map(option => [option.id, option]));
  return (['main', 'section', 'subcategory'] as const).flatMap(level => value[categoryKeys[level]].map(id => {
    const option = byId.get(id);
    return { id, level, label: option ? categoryPath(option, byId) : `Removed category ${id.slice(-6)}` };
  }));
}

/** Main categories, sections and subcategories in one tree. A ticked parent covers everything under it; with `excluded`,
 *  anything under it can be unticked to leave it out. */
export function CouponCategoryPicker({ label, hint, options, value, onChange, excluded }: {
  label: string; hint: string; options: CouponCategoryOption[]; value: CategorySelection;
  onChange: (value: CategorySelection, excluded: CategorySelection) => void; excluded?: CategorySelection;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [full, setFull] = useState(false);
  const byId = new Map(options.map(option => [option.id, option]));
  const ordered: CouponCategoryOption[] = [];
  const walk = (option: CouponCategoryOption) => { ordered.push(option); options.filter(row => row.parent === option.id).forEach(walk); };
  options.filter(option => !option.parent || !byId.has(option.parent)).forEach(walk);
  const parents = new Set(options.flatMap(option => option.parent && byId.has(option.parent) ? [option.parent] : []));
  const needle = query.trim().toLowerCase();
  const shown = ordered.filter(option => needle
    ? categoryPath(option, byId).toLowerCase().includes(needle)
    : ancestors(option, byId).every(parent => open.has(parent.id)));
  const picked = [...selectedCategories(value, options).map(item => ({ ...item, out: false })),
    ...(excluded ? selectedCategories(excluded, options).map(item => ({ ...item, out: true })) : [])];

  function change(option: CouponCategoryOption, on: boolean, everything = false) {
    const next = toggleCategory(options, value, excluded ?? null, option, on, everything);
    setFull(next.full);
    onChange(next.value, next.excluded);
  }
  function remove(id: string, level: CouponCategoryOption['level'], out: boolean) {
    setFull(false);
    const key = categoryKeys[level];
    const option = byId.get(id);
    if (out) onChange(value, { ...excluded!, [key]: excluded![key].filter(item => item !== id) });
    else if (option) change(option, false);
    else onChange({ ...value, [key]: value[key].filter(item => item !== id) }, excluded ?? noCategories());
  }
  const toggleOpen = (id: string) => setOpen(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  const quiet = buttonVariants({ variant: 'ghost', size: 'sm' });

  return <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
    <legend className="mb-1 text-sm font-medium text-ink">{label}</legend>
    <p className="m-0 text-xs text-mute">{hint}</p>
    {picked.length ? <ul className="m-0 flex max-h-32 list-none flex-wrap gap-2 overflow-y-auto p-0" aria-label={`${label}: selected`}>{picked.map(item =>
      <li key={`${item.out}${item.id}`} className={`flex min-w-0 max-w-full items-center gap-1 rounded-full ps-3 text-xs ${item.out ? 'border border-line text-mute' : 'bg-fill text-ink'}`}>
        <span className="min-w-0 wrap-anywhere py-1">{item.out ? `Left out: ${item.label}` : item.label}</span>
        <button type="button" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent" aria-label={`Remove ${item.out ? 'left out ' : ''}${item.label}`} onClick={() => remove(item.id, item.level, item.out)}><XMarkIcon className="size-4" /></button>
      </li>)}</ul> : null}
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="grid gap-2 border-b border-line p-2">
        <input className={inputClass} type="search" aria-label={`Search ${label.toLowerCase()}`} placeholder="Search categories" value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className={quiet} disabled={!options.length} onClick={() => { const all = selectAllCategories(options); setFull(all.full); onChange(all.value, excluded ?? noCategories()); }}>Select all</button>
          <button type="button" className={quiet} disabled={!picked.some(item => !item.out)} onClick={() => { setFull(false); onChange(noCategories(), excluded ?? noCategories()); }}>Clear</button>
          {parents.size && !needle ? <button type="button" className={`${quiet} ms-auto`} onClick={() => setOpen(open.size ? new Set() : parents)}>{open.size ? 'Collapse all' : 'Expand all'}</button> : null}
        </div>
      </div>
      <ul className="m-0 max-h-80 list-none overflow-y-auto p-1">
        {shown.map(option => {
          const chain = ancestors(option, byId);
          const leftOutBy = excluded ? [option, ...chain].find(row => isChosen(excluded, row)) : undefined;
          const cover = chain.find(parent => isChosen(value, parent));
          const checked = !leftOutBy && (isChosen(value, option) || !!cover);
          const under = parents.has(option.id) ? descendants(option.id, options) : [];
          const partial = !leftOutBy && (checked ? !!excluded && under.some(row => isChosen(excluded, row)) : under.some(row => isChosen(value, row)));
          // Without a left-out list, a covered row can only be changed through its parent. Inside a left-out parent, likewise.
          const locked = (!excluded && !!cover) || (!!leftOutBy && leftOutBy.id !== option.id);
          const note = leftOutBy ? (leftOutBy.id === option.id ? 'Left out' : `${leftOutBy.name} is left out`) : cover ? `In ${cover.name}` : partial ? 'Partly selected' : levels[option.level];
          return <li key={option.id} className={`flex items-center rounded-lg hover:bg-soft ${needle ? '' : indents[option.level]}`}>
            {!needle && parents.size ? parents.has(option.id)
              ? <button type="button" className="grid size-11 shrink-0 cursor-pointer place-items-center border-0 bg-transparent text-mute" aria-expanded={open.has(option.id)} aria-label={`Show what is inside ${option.name}`} onClick={() => toggleOpen(option.id)}><ChevronRightIcon className={`size-4 ${open.has(option.id) ? 'rotate-90' : ''}`} /></button>
              : <span aria-hidden="true" className="size-11 shrink-0" /> : null}
            <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 text-sm">
              <input type="checkbox" className="size-4 shrink-0 accent-ink" checked={checked && !partial} disabled={locked}
                ref={node => { if (node) node.indeterminate = partial; }} onChange={event => change(option, partial || event.target.checked, partial)} />
              <span className={`min-w-0 flex-1 wrap-anywhere ${option.level === 'main' ? 'font-medium' : ''} ${leftOutBy ? 'text-mute line-through' : ''}`}>{needle ? categoryPath(option, byId) : option.name}</span>
              <span className={`max-w-[40%] shrink-0 text-end text-xs text-mute ${leftOutBy || partial ? '' : 'max-sm:hidden'}`}>{note}</span>
            </label>
          </li>;
        })}
        {!shown.length ? <li className="px-2 py-3 text-xs text-mute">{options.length ? 'No matching categories.' : 'Categories could not be loaded. Reload the page to try again.'}</li> : null}
      </ul>
    </div>
    {full ? <p role="alert" className="m-0 text-xs font-medium text-bad">That is more categories than one coupon can hold. Choose a main category instead of its parts, or apply the coupon to all products.</p> : null}
  </fieldset>;
}
