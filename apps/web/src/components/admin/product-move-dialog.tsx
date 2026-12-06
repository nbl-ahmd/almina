'use client';
import { useRef, useState } from 'react';
import type { ProductMoveResult } from '@almina/contracts';
import { adminRequest } from './controls';
import { CategoryDialog, DialogActions } from './category-dialog';
import { Combobox } from './shadcn/combobox';
import { parsePlacement } from '../../lib/admin/taxonomy-options';

const chunk = 100;
export type MoveOutcome = { changed: number; sectionChanges: number; batches: string[]; refused: string[] };
/** Runs the move in requests of 100 products and adds the answers up. A failed request stops the rest and is reported. */
export async function runMove(ids: string[], place: { category: string; subcategory: string }, dryRun: boolean): Promise<MoveOutcome> {
  const total: MoveOutcome = { changed: 0, sectionChanges: 0, batches: [], refused: [] };
  for (let at = 0; at < ids.length; at += chunk) {
    const result = await adminRequest('taxonomy/move', 'POST', { ...place, dryRun, ids: ids.slice(at, at + chunk) }) as ProductMoveResult;
    total.changed += result.changed; total.sectionChanges += result.sectionChanges;
    if (result.batch) total.batches.push(result.batch);
    for (const row of result.results) if (!row.ok && row.reason) total.refused.push(row.reason);
  }
  return total;
}
export async function undoMove(batches: string[]) {
  let restored = 0;
  for (const batch of batches) restored += (await adminRequest('taxonomy/move/undo', 'POST', { batch }) as ProductMoveResult).changed;
  return restored;
}

/** Moves the ticked products to one section or subcategory. A count of what would change is shown before anything is saved. */
export function ProductMoveDialog({ options, ids, onClose, onDone }: {
  options: { value: string; label: string }[]; ids: string[]; onClose: () => void; onDone: (outcome: MoveOutcome, destination: string) => void;
}) {
  const [value, setValue] = useState('');
  const [preview, setPreview] = useState<MoveOutcome | 'loading' | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const latest = useRef(0);
  const products = `${ids.length} ${ids.length === 1 ? 'product' : 'products'}`;
  function choose(next: string) {
    setValue(next); setError('');
    const { category, subcategory } = parsePlacement(next);
    const run = ++latest.current;
    if (!category) { setPreview(null); return; }
    setPreview('loading');
    runMove(ids, { category, subcategory }, true)
      .then(result => { if (run === latest.current) setPreview(result); })
      .catch(failure => { if (run === latest.current) { setPreview(null); setError(failure instanceof Error ? failure.message : 'The preview could not be made.'); } });
  }
  async function apply() {
    const { category, subcategory } = parsePlacement(value);
    setPending(true); setError('');
    try { onDone(await runMove(ids, { category, subcategory }, false), options.find(item => item.value === value)?.label ?? ''); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The products could not be moved. Try again.'); setPending(false); }
  }
  const ready = preview && preview !== 'loading';
  return <CategoryDialog open onClose={onClose} title="Move to a category" description={`Choose where ${products} should be listed. Price, stock and visibility never change.`}>
    <form className="grid gap-4" onSubmit={event => { event.preventDefault(); if (ready && preview.changed) void apply(); }}>
      <div className="grid gap-1.5">
        <label htmlFor="product-move-place" className="text-[13px] font-medium text-ink">Move to</label>
        <Combobox id="product-move-place" value={value} options={options} onValueChange={choose} limit={80} placeholder="Choose a section or subcategory" searchPlaceholder="Search categories" />
      </div>
      <div role="status" className="min-h-10 rounded-lg bg-fill px-3 py-2 text-[13px] text-ink-2">
        {!value ? 'Choose where they go to see how many products change.' : preview === 'loading' ? 'Checking…' : ready
          ? <>
            <strong>{preview.changed} of {products}</strong> will change{preview.changed === ids.length ? '' : `; ${ids.length - preview.changed} already there or not movable`}.
            {preview.sectionChanges ? <span className="mt-1 block text-warn">{preview.sectionChanges} {preview.sectionChanges === 1 ? 'leaves its' : 'leave their'} current section. Coupons and wholesale access are set by section, so they follow the new section.</span> : null}
            {preview.refused.length ? <span className="mt-1 block">Not changed: {preview.refused[0]}</span> : null}
          </> : 'Pick a destination again.'}
      </div>
      <p className="m-0 text-xs text-mute">Every change is recorded, and you can undo it right after.</p>
      <DialogActions pending={pending} error={error} submit={ready && preview.changed ? `Move ${preview.changed} ${preview.changed === 1 ? 'product' : 'products'}` : 'Move'} onCancel={onClose} />
    </form>
  </CategoryDialog>;
}
