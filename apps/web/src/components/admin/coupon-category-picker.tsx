'use client';
import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { CouponCategoryOption } from '@almina/contracts';
import { inputClass } from './shadcn/styles';

export type CategorySelection = { mainCategoryIds: string[]; categoryIds: string[]; subcategoryIds: string[] };
const keys = { main: 'mainCategoryIds', section: 'categoryIds', subcategory: 'subcategoryIds' } as const;
const levels = { main: 'Main category', section: 'Section', subcategory: 'Subcategory' } as const;
const limits = { main: 30, section: 100, subcategory: 100 } as const;

export function categoryPath(option: CouponCategoryOption, byId: ReadonlyMap<string, CouponCategoryOption>) {
  const names = [option.name];
  for (let parent = option.parent, depth = 0; parent && depth < 2; depth++) {
    const row = byId.get(parent);
    if (!row) break;
    names.unshift(row.name); parent = row.parent;
  }
  return names.join(' › ');
}

/** Names of everything selected, for chips and the coupon summary. An id no longer in the tree stays visible. */
export function selectedCategories(value: CategorySelection, options: CouponCategoryOption[]) {
  const byId = new Map(options.map(option => [option.id, option]));
  return (['main', 'section', 'subcategory'] as const).flatMap(level => value[keys[level]].map(id => {
    const option = byId.get(id);
    return { id, level, label: option ? categoryPath(option, byId) : `Removed category ${id.slice(-6)}` };
  }));
}

/** Main categories, their sections and subcategories in one searchable tree. Choosing a level covers everything under it. */
export function CouponCategoryPicker({ label, hint, options, value, onChange }: {
  label: string; hint: string; options: CouponCategoryOption[]; value: CategorySelection; onChange: (value: CategorySelection) => void;
}) {
  const [query, setQuery] = useState('');
  const byId = new Map(options.map(option => [option.id, option]));
  const children = (parent: string) => options.filter(option => option.parent === parent);
  const ordered: CouponCategoryOption[] = [];
  const walk = (option: CouponCategoryOption) => { ordered.push(option); children(option.id).forEach(walk); };
  options.filter(option => !option.parent || !byId.has(option.parent)).forEach(walk);
  const needle = query.trim().toLowerCase();
  const shown = needle ? ordered.filter(option => categoryPath(option, byId).toLowerCase().includes(needle)) : ordered;
  const chosen = (option: CouponCategoryOption) => value[keys[option.level]].includes(option.id);
  const coveredBy = (option: CouponCategoryOption) => {
    for (let parent = option.parent ? byId.get(option.parent) : undefined; parent; parent = parent.parent ? byId.get(parent.parent) : undefined) {
      if (chosen(parent)) return parent;
    }
    return undefined;
  };
  function toggle(id: string, level: CouponCategoryOption['level'], on: boolean) {
    const key = keys[level];
    onChange({ ...value, [key]: on ? [...value[key], id].slice(0, limits[level]) : value[key].filter(item => item !== id) });
  }
  const picked = selectedCategories(value, options);
  return <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
    <legend className="mb-1 text-sm font-medium text-ink">{label}</legend>
    <p className="m-0 text-xs text-mute">{hint}</p>
    {picked.length ? <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={`${label}: selected`}>{picked.map(item =>
      <li key={item.id} className="flex min-w-0 max-w-full items-center gap-1 rounded-full bg-fill ps-3 text-xs text-ink">
        <span className="min-w-0 wrap-anywhere py-1">{item.label}</span>
        <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full border-0 bg-transparent" aria-label={`Remove ${item.label}`} onClick={() => toggle(item.id, item.level, false)}><XMarkIcon className="size-4" /></button>
      </li>)}</ul> : null}
    <input className={inputClass} type="search" aria-label={`Search ${label.toLowerCase()}`} placeholder="Search categories" value={query} onChange={event => setQuery(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
    <ul className="m-0 max-h-64 list-none overflow-y-auto rounded-xl border border-line bg-surface p-1">
      {shown.map(option => {
        const parent = coveredBy(option);
        const indent = needle ? '' : option.level === 'main' ? '' : option.level === 'section' ? 'ps-5' : 'ps-10';
        return <li key={option.id} className={indent}>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-soft">
            <input type="checkbox" className="size-4 shrink-0" checked={chosen(option) || !!parent} disabled={!!parent} onChange={event => toggle(option.id, option.level, event.target.checked)} />
            <span className="min-w-0 flex-1 wrap-anywhere">{needle ? categoryPath(option, byId) : option.name}</span>
            <span className="shrink-0 text-xs text-mute">{parent ? `In ${parent.name}` : levels[option.level]}</span>
          </label>
        </li>;
      })}
      {!shown.length ? <li className="px-2 py-3 text-xs text-mute">{options.length ? 'No matching categories.' : 'Categories could not be loaded. Reload the page to try again.'}</li> : null}
    </ul>
  </fieldset>;
}
