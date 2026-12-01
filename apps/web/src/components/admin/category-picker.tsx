'use client';
import { useMemo, useState } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { Taxonomy } from '@almina/contracts';
import { Combobox } from './shadcn/combobox';
import { buttonVariants } from './ui';
import { NewPlacementDialog, loadTaxonomy } from './category-dialog';
import { parsePlacement, placementOptions, placementValue, savedPlacement } from '../../lib/admin/taxonomy-options';

/** One searchable choice of the most precise category. It submits `category` (the section) and `subcategory` (empty when
 *  none), and opens a guided dialog for anything that does not exist yet. */
export function CategoryPicker({ id, label, taxonomy: initial, category, subcategory, fallbackLabel }: {
  id: string; label: string; taxonomy: Taxonomy; category?: string | undefined; subcategory?: string | undefined; fallbackLabel?: string | undefined;
}) {
  const [taxonomy, setTaxonomy] = useState(initial);
  const [value, setValue] = useState(category ? savedPlacement(initial, category, subcategory) : '');
  const [adding, setAdding] = useState<string | null>(null);
  const options = useMemo(() => {
    const list = placementOptions(taxonomy);
    // A product can sit in an archived category; keep showing it rather than silently changing it on save.
    if (category && !list.some(option => parsePlacement(option.value).category === category)) list.push({ value: category, label: `${fallbackLabel || 'Current category'} (not available)` });
    return list;
  }, [taxonomy, category, fallbackLabel]);
  const chosen = parsePlacement(value);
  const labelled = options.find(option => option.value === value)?.label ?? '';
  return <div className="grid min-w-0 content-start gap-1.5 sm:col-span-2">
    <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
    <input type="hidden" name="category" value={chosen.category} />
    <input type="hidden" name="subcategory" value={chosen.subcategory} />
    <Combobox id={id} value={value} options={options} onValueChange={setValue} limit={80}
      placeholder="Choose the most precise category" searchPlaceholder="Search categories"
      onOpen={() => { void loadTaxonomy().then(setTaxonomy).catch(() => undefined); }}
      action={{ label: typed => typed ? `Add “${typed}” as a new category…` : 'Add a new category…', run: setAdding }} />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="m-0 min-w-0 text-xs text-mute" aria-live="polite">{labelled ? `Saved in ${labelled}.` : 'Pick a subcategory where one fits, otherwise its section.'}</p>
      <button type="button" className={buttonVariants({ variant: 'ghost', size: 'sm' })} onClick={() => setAdding('')}><PlusIcon className="size-4" aria-hidden="true" />Add a category</button>
    </div>
    {adding === null ? null : <NewPlacementDialog taxonomy={taxonomy} start={{ name: adding, category: chosen.category }} onClose={() => setAdding(null)}
      onDone={placement => { setTaxonomy(placement.taxonomy); setValue(placementValue(placement.category, placement.subcategory || undefined)); setAdding(null); }} />}
  </div>;
}
