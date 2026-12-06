'use client';
import { useId, useState, type ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { adminRequest } from './controls';
import { buttonVariants } from './ui';
import { inputClass, selectClass } from './shadcn/styles';
import { adminPortal } from './cn';
import { readAdminTaxonomy } from '../../lib/admin/taxonomy-options';
import type { Taxonomy } from '@almina/contracts';

export async function loadTaxonomy(): Promise<Taxonomy> {
  const taxonomy = readAdminTaxonomy(await adminRequest('taxonomy'));
  if (!taxonomy) throw new Error('The category list could not be read. Reload and try again.');
  return taxonomy;
}
export async function createRecord(path: 'taxonomy/main-categories' | 'taxonomy/sections' | 'taxonomy/subcategories', body: Record<string, string>) {
  const result = await adminRequest(path, 'POST', body) as { _id?: unknown } | null;
  if (typeof result?._id !== 'string') throw new Error('The category was saved but could not be selected. Reload and choose it.');
  return result._id;
}

/** The admin dialog frame: a bottom sheet on phones, centred above that. */
export function CategoryDialog({ title, description, open, onClose, children, wide = false }: { title: string; description: string; open: boolean; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <Dialog.Portal container={adminPortal()}>
      <Dialog.Overlay className="fixed inset-0 z-[80] bg-ink/40" />
      <Dialog.Content className={`fixed left-1/2 top-1/2 z-[81] max-h-[calc(100dvh-32px)] ${wide ? 'w-[min(720px,calc(100vw-32px))]' : 'w-[min(480px,calc(100vw-32px))]'} -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-surface p-5 text-ink shadow-pop max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[92dvh] max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none`}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div><Dialog.Title className="m-0 text-lg font-semibold">{title}</Dialog.Title><Dialog.Description className="m-0 mt-1 text-[13px] leading-5 text-mute">{description}</Dialog.Description></div>
          <Dialog.Close asChild><button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-lg border-0 bg-transparent text-ink hover:bg-fill"><XMarkIcon className="size-5" aria-hidden="true" /></button></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
export function TextField({ label, value, onChange, hint, required, arabic }: { label: string; value: string; onChange: (value: string) => void; hint?: string; required?: boolean; arabic?: boolean }) {
  const id = useId();
  return <div className="grid min-w-0 gap-1.5">
    <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
    <input id={id} className={inputClass} value={value} maxLength={80} required={required} {...(arabic ? { dir: 'rtl', lang: 'ar' } : {})} aria-describedby={hint ? `${id}-hint` : undefined} onChange={event => onChange(event.target.value)} />
    {hint ? <p id={`${id}-hint`} className="m-0 text-xs text-mute">{hint}</p> : null}
  </div>;
}
export function SelectField({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; hint?: string }) {
  const id = useId();
  return <div className="grid min-w-0 gap-1.5">
    <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
    <select id={id} className={selectClass} value={value} aria-describedby={hint ? `${id}-hint` : undefined} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    {hint ? <p id={`${id}-hint`} className="m-0 text-xs text-mute">{hint}</p> : null}
  </div>;
}
export function DialogActions({ pending, error, submit, onCancel }: { pending: boolean; error: string; submit: string; onCancel: () => void }) {
  return <>
    {error ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad">{error}</p> : null}
    <div className="flex justify-end gap-2 max-sm:flex-col-reverse">
      <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={onCancel} disabled={pending}>Cancel</button>
      <button type="submit" className={buttonVariants({ variant: 'primary' })} disabled={pending}>{pending ? 'Saving…' : submit}</button>
    </div>
  </>;
}

const NEW = 'new';
export type NewPlacement = { taxonomy: Taxonomy; category: string; subcategory: string; label: string };
type Start = { name: string; category: string };

/** Walks an administrator down the three levels, creating whichever are missing, and returns the chosen place. Anything
 *  created stays selected if a later step fails, so pressing the button again never makes a duplicate. */
export function NewPlacementDialog({ taxonomy: initial, start, onClose, onDone }: { taxonomy: Taxonomy; start: Start; onClose: () => void; onDone: (placement: NewPlacement) => void }) {
  const [taxonomy, setTaxonomy] = useState(initial);
  const current = initial.sections.find(section => section._id === start.category);
  const [main, setMain] = useState(current?.mainCategory ?? '');
  const [section, setSection] = useState(current?._id ?? '');
  // What was typed in the picker is most likely the missing, most precise name.
  const [sub, setSub] = useState(start.name ? NEW : '');
  const [names, setNames] = useState({ main: '', mainAr: '', section: '', sectionAr: '', sub: start.name, subAr: '' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const change = (key: keyof typeof names) => (value: string) => setNames(previous => ({ ...previous, [key]: value }));

  const knownMains = new Set(taxonomy.mainCategories.map(item => item._id));
  const sections = main === NEW ? [] : taxonomy.sections.filter(item => main ? item.mainCategory === main : !item.mainCategory || !knownMains.has(item.mainCategory));
  const subcategories = section && section !== NEW ? taxonomy.subcategories.filter(item => item.category === section) : [];
  const hidden = (item: { name: string; disabled?: boolean | undefined }) => item.disabled ? `${item.name} (hidden)` : item.name;

  async function save() {
    if (!section) { setError('Choose a section, or add a new one. Products are placed in a section or a subcategory.'); return; }
    const missing = [main === NEW && !names.main.trim() ? 'the main category name' : '', section === NEW && !names.section.trim() ? 'the section name' : '', sub === NEW && !names.sub.trim() ? 'the subcategory name' : ''].filter(Boolean);
    if (missing.length) { setError(`Enter ${missing.join(' and ')}.`); return; }
    setPending(true); setError('');
    const arabic = (value: string) => value.trim() ? { nameAr: value.trim() } : {};
    try {
      let mainId = main, sectionId = section, subId = sub;
      if (mainId === NEW) {
        mainId = await createRecord('taxonomy/main-categories', { name: names.main.trim(), ...arabic(names.mainAr) });
        setMain(mainId); setTaxonomy(await loadTaxonomy());
      }
      if (sectionId === NEW) {
        sectionId = await createRecord('taxonomy/sections', { name: names.section.trim(), ...arabic(names.sectionAr), ...(mainId ? { mainCategory: mainId } : {}) });
        setSection(sectionId); setTaxonomy(await loadTaxonomy());
      }
      if (subId === NEW) {
        subId = await createRecord('taxonomy/subcategories', { category: sectionId, name: names.sub.trim(), ...arabic(names.subAr) });
        setSub(subId);
      }
      const latest = await loadTaxonomy();
      const chosen = latest.sections.find(item => item._id === sectionId);
      const parts = [latest.mainCategories.find(item => item._id === chosen?.mainCategory)?.name, chosen?.name, latest.subcategories.find(item => item._id === subId)?.name];
      onDone({ taxonomy: latest, category: sectionId, subcategory: subId, label: parts.filter(Boolean).join(' › ') });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The category could not be added.');
      await loadTaxonomy().then(setTaxonomy).catch(() => undefined);
    } finally { setPending(false); }
  }

  return <CategoryDialog open onClose={onClose} title="Add a category" description="Choose each level, or add the one that is missing. The product is then placed in the most precise level you pick.">
    {/* Not a form: this dialog opens above the product form, and its Enter key must never save the product. */}
    <div className="grid gap-4" onKeyDown={event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); void save(); } }}>
      <SelectField label="Main category" value={main} onChange={value => { setMain(value); setSection(''); setSub(''); }}
        options={[{ value: '', label: 'No main category' }, ...taxonomy.mainCategories.map(item => ({ value: item._id, label: hidden(item) })), { value: NEW, label: '+ New main category' }]} />
      {main === NEW ? <div className="grid gap-3 sm:grid-cols-2"><TextField label="New main category name" value={names.main} onChange={change('main')} /><TextField label="Main category name in Arabic" value={names.mainAr} onChange={change('mainAr')} arabic /></div> : null}
      <SelectField label="Section" value={section} onChange={value => { setSection(value); setSub(''); }}
        options={[{ value: '', label: 'Choose a section' }, ...sections.map(item => ({ value: item._id, label: hidden(item) })), { value: NEW, label: '+ New section' }]} />
      {section === NEW ? <div className="grid gap-3 sm:grid-cols-2"><TextField label="New section name" value={names.section} onChange={change('section')} /><TextField label="Section name in Arabic" value={names.sectionAr} onChange={change('sectionAr')} arabic /></div> : null}
      <SelectField label="Subcategory" value={sub} onChange={setSub}
        options={[{ value: '', label: 'No subcategory' }, ...subcategories.map(item => ({ value: item._id, label: hidden(item) })), { value: NEW, label: '+ New subcategory' }]} />
      {sub === NEW ? <div className="grid gap-3 sm:grid-cols-2"><TextField label="New subcategory name" value={names.sub} onChange={change('sub')} /><TextField label="Subcategory name in Arabic" value={names.subAr} onChange={change('subAr')} arabic /></div> : null}
      <p className="m-0 text-xs text-mute">Pictures can be added later in Categories.</p>
      {error ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad">{error}</p> : null}
      <div className="flex justify-end gap-2 max-sm:flex-col-reverse">
        <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={onClose} disabled={pending}>Cancel</button>
        <button type="button" className={buttonVariants({ variant: 'primary' })} disabled={pending} onClick={() => void save()}>{pending ? 'Saving…' : [main, section, sub].includes(NEW) ? 'Add and select' : 'Select'}</button>
      </div>
    </div>
  </CategoryDialog>;
}
