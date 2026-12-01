'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { starterPreviewSchema, starterStepSchema, type StarterCounts, type StarterPreview } from '@almina/contracts';
import { adminRequest } from './controls';
import { CategoryDialog } from './category-dialog';
import { buttonVariants } from './ui';

const count = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString('en-AE')} ${value === 1 ? one : many}`;
/** One line saying what a main category brings, leaving out what it does not. */
function summary({ mainCategories, placed, created, subcategories }: StarterCounts) {
  return [
    mainCategories ? 'new main category' : '',
    placed ? `moves ${count(placed, 'existing section')} into it` : '',
    created ? `adds ${count(created, 'empty section')}` : '',
    subcategories ? `adds ${count(subcategories, 'subcategory', 'subcategories')}` : '',
  ].filter(Boolean).join(' · ') || 'nothing to add';
}

/** Shows what the suggested tree would add, then adds it one main category at a time. The server holds the tree and
 *  decides each step, so closing this or losing the connection never adds anything twice. */
export function StarterTreeDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [preview, setPreview] = useState<StarterPreview | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminRequest('taxonomy/starter').then(value => { if (active) setPreview(starterPreviewSchema.parse(value)); })
      .catch(() => { if (active) setError('The list of changes could not be loaded. Select Try again.'); });
    return () => { active = false; };
  }, [attempt]);

  async function add() {
    if (!preview) return;
    setRunning(true); setError('');
    try {
      // One request per remaining step. The limit only stops a server that never reports the end.
      for (let step = preview.completed; step < preview.total; step++) {
        const next = preview.groups[step - preview.completed]?.name;
        setProgress(next ? `Adding ${next} (${step + 1} of ${preview.total - 1})…` : 'Finishing…');
        if (starterStepSchema.parse(await adminRequest('taxonomy/starter', 'POST')).complete) {
          toast.success('Starter categories added'); router.refresh(); onClose(); return;
        }
        router.refresh();
      }
      throw new Error('The last step did not finish.');
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : 'The request failed.';
      setError(`Stopped before the end: ${reason} What was added is kept. Select Continue to carry on; nothing is added twice.`);
      router.refresh();
      // Read again what is left.
      setAttempt(value => value + 1);
    } finally { setRunning(false); setProgress(''); }
  }

  const resumed = Boolean(preview?.completed);
  return <CategoryDialog open onClose={() => { if (!running) onClose(); }} title="Add starter categories"
    description="Suggested main categories, sections and subcategories with Arabic names. Nothing you have is renamed, hidden or deleted, and no product changes. You can edit all of it afterwards.">
    <div className="grid gap-4">
      {!preview ? <p role="status" className="m-0 text-[13px] text-mute">{error ? 'Nothing has been listed yet.' : 'Checking your categories…'}</p>
        : !preview.available ? <p role="status" className="m-0 text-[13px] text-mute">The starter categories have already been added, or you have set up your own main categories.</p>
        : <>
          <ul aria-label="Main categories to add" className="m-0 grid list-none gap-0 p-0">
            {preview.groups.map(group => <li key={group.name} className="border-t border-line py-2.5 first:border-t-0 first:pt-0">
              <p className="m-0 flex flex-wrap justify-between gap-x-3 text-sm font-medium"><span>{group.name}</span><span dir="rtl" lang="ar">{group.nameAr}</span></p>
              <p className="m-0 text-xs text-mute">{summary(group.counts)}</p>
              {group.skipped.length ? <ul aria-label={`Left as it is in ${group.name}`} className="m-0 mt-1 list-none p-0 text-xs text-warn">{group.skipped.map(line => <li key={line}>{line}</li>)}</ul> : null}
              {group.actions.length ? <details className="mt-1 text-xs text-ink-2"><summary className="cursor-pointer text-mute">Show every change</summary>
                <ul className="m-0 mt-1 max-h-40 overflow-y-auto pl-4">{group.actions.map(line => <li key={line}>{line}</li>)}</ul></details> : null}
            </li>)}
          </ul>
          <p className="m-0 text-xs text-mute">Moving a section into a main category does not move its products. A section the shop does not have yet starts empty.</p>
        </>}
      {error ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad">{error}</p> : null}
      <p role="status" className="m-0 text-[13px] font-medium text-ink empty:hidden">{progress}</p>
      <div className="flex justify-end gap-2 max-sm:flex-col-reverse">
        <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={onClose} disabled={running}>{preview && !preview.available ? 'Close' : 'Cancel'}</button>
        {!preview ? error ? <button type="button" className={buttonVariants({ variant: 'primary' })} onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button> : null
          : preview.available ? <button type="button" className={buttonVariants({ variant: 'primary' })} disabled={running} onClick={() => void add()}>{running ? 'Adding…' : resumed ? 'Continue' : 'Add categories'}</button> : null}
      </div>
    </div>
  </CategoryDialog>;
}
