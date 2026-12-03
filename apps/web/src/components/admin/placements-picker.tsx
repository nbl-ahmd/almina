'use client';
import { useMemo, useRef, useState } from 'react';
import { RectangleGroupIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { productPlacementLimit, type ProductPlacement, type Taxonomy } from '@almina/contracts';
import { buttonVariants } from './ui';
import { PlacementTreeDialog } from './placement-tree-dialog';
import { loadTaxonomy } from './category-dialog';
import { parsePlacement, placementOptions, placementValue } from '../../lib/admin/taxonomy-options';

const asValue = (place: ProductPlacement) => placementValue(place.category, place.subcategory);
const sameList = (left: string[], right: string[]) => left.length === right.length && [...left].sort().join('|') === [...right].sort().join('|');

/** The extra places a product is listed in, as removable chips with one searchable picker of full paths. Its main place is
 *  chosen in the category picker above. The list is sent as `placements` only when it differs from what is saved, so
 *  saving anything else never rewrites it. */
export function PlacementsPicker({ id, label, taxonomy: initial, placements }: { id: string; label: string; taxonomy: Taxonomy; placements: ProductPlacement[] }) {
  const [taxonomy, setTaxonomy] = useState(initial);
  const saved = useMemo(() => placements.map(asValue), [placements]);
  const [items, setItems] = useState(saved);
  const [open, setOpen] = useState(false);
  const [main, setMain] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const options = useMemo(() => placementOptions(taxonomy), [taxonomy]);
  const nameOf = (value: string) => options.find(option => option.value === value)?.label.replace(/ \(no subcategory\)$/, '') ?? 'Category no longer available';
  return <div ref={box} className="grid min-w-0 content-start gap-1.5 sm:col-span-2">
    <p className="m-0 text-[13px] font-medium text-ink">{label}</p>
    {sameList(items, saved) ? null : <input type="hidden" name="placements" value={JSON.stringify(items.map(value => { const { category, subcategory } = parsePlacement(value); return subcategory ? { category, subcategory } : { category }; }))} />}
    {items.length ? <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Also listed in">
      {items.map(value => <li key={value} className="flex max-w-full items-center gap-1 rounded-full bg-sunken py-1 pl-3 pr-1 text-xs text-ink">
        <span className="min-w-0 break-words">{nameOf(value)}</span>
        <button type="button" aria-label={`Remove ${nameOf(value)}`} className="grid size-6 shrink-0 place-items-center rounded-full text-mute hover:bg-line hover:text-ink"
          onClick={() => setItems(list => list.filter(item => item !== value))}><XMarkIcon className="size-4" aria-hidden="true" /></button>
      </li>)}
    </ul> : null}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" id={id} className={buttonVariants({ variant: 'outline', size: 'sm' })} aria-haspopup="dialog" onClick={() => {
        const form = box.current?.closest('form');
        setMain(placementValue(String(form?.querySelector<HTMLInputElement>('input[name="category"]')?.value ?? ''), String(form?.querySelector<HTMLInputElement>('input[name="subcategory"]')?.value ?? '') || undefined));
        setOpen(true);
        void loadTaxonomy().then(setTaxonomy).catch(() => undefined);
      }}><RectangleGroupIcon className="size-4" aria-hidden="true" />Choose categories</button>
      {items.length >= productPlacementLimit ? <span className="text-xs text-mute">The most a product can have is {productPlacementLimit} extra places.</span> : null}
    </div>
    {open ? <PlacementTreeDialog taxonomy={taxonomy} selected={items} main={main} onClose={() => setOpen(false)}
      onDone={values => { setItems(values.slice(0, productPlacementLimit)); setOpen(false); }} /> : null}
    <p className="m-0 text-xs text-mute">The product also appears on these category pages. Its address, breadcrumbs, prices and stock stay as they are.</p>
  </div>;
}
