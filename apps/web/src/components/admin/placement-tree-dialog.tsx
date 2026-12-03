'use client';
import { useMemo, useState } from 'react';
import type { Taxonomy } from '@almina/contracts';
import { CategoryDialog } from './category-dialog';
import { buttonVariants } from './ui';
import { inputClass } from './shadcn/styles';
import { adminGroups, placementValue } from '../../lib/admin/taxonomy-options';

const hiddenNote = (name: string, hidden: boolean | undefined) => hidden ? `${name} (hidden)` : name;

/** Tick every place a product is listed in, browsing main category › section › subcategory. `main` is the product's own
 *  place: it is shown ticked and cannot be unticked here. Nothing is applied until Done. */
export function PlacementTreeDialog({ taxonomy, selected, main, onClose, onDone }: {
  taxonomy: Taxonomy; selected: string[]; main: string; onClose: () => void; onDone: (values: string[]) => void;
}) {
  const [chosen, setChosen] = useState(new Set(selected));
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...path: string[]) => !words.length || words.every(word => path.join(' ').toLowerCase().includes(word));
  const groups = useMemo(() => adminGroups(taxonomy), [taxonomy]);
  const toggle = (value: string) => setChosen(current => { const next = new Set(current); if (!next.delete(value)) next.add(value); return next; });
  const check = (value: string, label: string, note?: string) => {
    const isMain = value === main;
    return <label key={value} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] text-ink hover:bg-fill has-[:disabled]:cursor-default has-[:disabled]:opacity-70">
      <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-ink,#111)]" checked={isMain || chosen.has(value)} disabled={isMain} onChange={() => toggle(value)} />
      <span className="min-w-0 break-words">{label}{note ? <span className="text-mute"> · {note}</span> : null}{isMain ? <span className="text-mute"> · Main category</span> : null}</span>
    </label>;
  };
  const content = groups.map(({ main: group, sections }) => {
    const groupName = group ? hiddenNote(group.name, group.disabled) : 'Not in a main category';
    const rows = sections.flatMap(section => {
      const sectionName = hiddenNote(section.name, section.disabled);
      const subs = section.subcategories.filter(item => matches(groupName, sectionName, item.name));
      const own = matches(groupName, sectionName);
      if (!subs.length && !own) return [];
      return [<div key={section._id} className="grid gap-0.5 py-1">
        <p className="m-0 px-2 text-xs font-semibold uppercase tracking-wide text-mute">{sectionName}</p>
        {section.subcategories.length ? null : check(section._id, sectionName)}
        {section.subcategories.length && own ? check(section._id, 'Section page only', 'no subcategory') : null}
        {(words.length && !own ? subs : section.subcategories).map(item => check(placementValue(section._id, item._id), hiddenNote(item.name, item.disabled)))}
      </div>];
    });
    if (!rows.length) return null;
    const count = sections.reduce((total, section) => total + [section._id, ...section.subcategories.map(item => placementValue(section._id, item._id))].filter(value => chosen.has(value) && value !== main).length, 0);
    return <details key={group?._id ?? 'none'} open={Boolean(words.length) || count > 0 || sections.some(section => main === section._id || main.startsWith(`${section._id}:`))} className="rounded-xl border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-semibold text-ink">
        <span>{groupName}</span>{count ? <span className="rounded-full bg-fill px-2 py-0.5 text-xs font-medium">{count} selected</span> : null}
      </summary>
      <div className="grid gap-1 border-t border-line px-1 pb-2">{rows}</div>
    </details>;
  });
  const total = [...chosen].filter(value => value !== main).length;
  return <CategoryDialog open onClose={onClose} title="Also list in" description="Tick every category this product should also appear in. Its main category, address, prices and stock stay as they are.">
    <div className="grid gap-3">
      <input type="search" className={inputClass} placeholder="Search categories" aria-label="Search categories" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="grid max-h-[min(55dvh,420px)] gap-2 overflow-y-auto pr-1" role="group" aria-label="Categories">
        {content}
        {words.length && !content.some(Boolean) ? <p className="m-0 px-2 py-4 text-center text-[13px] text-mute">No category matches “{query.trim()}”.</p> : null}
      </div>
      <div className="flex justify-end gap-2 max-sm:flex-col-reverse">
        <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={onClose}>Cancel</button>
        <button type="button" className={buttonVariants({ variant: 'primary' })} onClick={() => onDone([...chosen].filter(value => value !== main))}>{total ? `Done · ${total} selected` : 'Done'}</button>
      </div>
    </div>
  </CategoryDialog>;
}
