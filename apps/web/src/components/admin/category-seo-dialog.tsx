'use client';
import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { taxonomySeoLimits, type TaxonomyLevel, type TaxonomySeo } from '@almina/contracts';
import { adminRequest } from './controls';
import { CategoryDialog, DialogActions } from './category-dialog';
import { inputClass, textareaClass } from './shadcn/styles';
import { categoryContent } from '../../lib/catalog/category-content';
import { categoryPath } from '../../lib/catalog/model';
import { brandSuffix, searchPreview, seoLengths } from '../../lib/catalog/category-seo';

const levelNames: Record<TaxonomyLevel, string> = { main: 'main category', section: 'section', subcategory: 'subcategory' };
/** The text the shop writes itself when a field is left empty. Shown as the placeholder so staff see what they replace. */
export function generatedCopy(level: TaxonomyLevel, name: string, parent?: string) {
  return {
    title: `${name} Products Online in UAE & Ras Al Khaimah`,
    description: level === 'subcategory' ? `Explore ${name} in ${parent ?? 'our range'} at Al Mina Pharmacy, Ras Al Khaimah, with UAE delivery. Compare current prices and pack sizes.` : categoryContent(name).description,
    h1: name,
  };
}
function Counter({ id, label, value, max, hint, ideal, children }: { id: string; label: string; value: string; max: number; hint: string; ideal?: number; children: React.ReactNode }) {
  const over = ideal !== undefined && value.length > ideal;
  return <div className="grid gap-1.5">
    <div className="flex items-baseline justify-between gap-3"><label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
      <span className={`text-xs tabular-nums ${over ? 'text-warn' : 'text-mute'}`} aria-live="polite">{value.length}/{max}{over ? ` · may be cut off after ${ideal}` : ''}</span></div>
    {children}
    <p id={`${id}-hint`} className="m-0 text-xs text-mute">{hint}</p>
  </div>;
}

/** Search title, description, heading and page copy for one category page, with a preview of the search result. */
export function CategorySeoDialog({ level, id, name, parent, seo, onClose }: { level: TaxonomyLevel; id: string; name: string; parent?: string | undefined; seo: TaxonomySeo | undefined; onClose: () => void }) {
  const router = useRouter();
  const base = useId();
  const generated = generatedCopy(level, name, parent);
  const [form, setForm] = useState({ title: seo?.title ?? '', description: seo?.description ?? '', h1: seo?.h1 ?? '', body: seo?.body ?? '' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof form) => (value: string) => setForm(previous => ({ ...previous, [key]: value }));
  const preview = searchPreview(form.title.trim() || generated.title, form.description.trim() || generated.description, 'alminapharmacy.com', categoryPath(name, id));
  async function save() {
    setPending(true); setError('');
    try {
      await adminRequest('taxonomy/seo', 'PUT', { level, id, seo: { title: form.title.trim(), description: form.description.trim(), h1: form.h1.trim(), body: form.body.trim() } });
      toast.success(`Search copy for ${name} saved`); router.refresh(); onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The search copy could not be saved.'); }
    finally { setPending(false); }
  }
  return <CategoryDialog wide open onClose={onClose} title={`Search copy for ${name}`}
    description={`What search engines and shoppers read on the ${levelNames[level]} page. Leave a field empty to keep the text the shop writes itself. Changes show in the shop within a few minutes.`}>
    <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void save(); }}>
      <figure className="m-0 grid gap-0.5 rounded-lg border border-line bg-fill p-3" aria-label="How the page may look in search results">
        <span className="truncate text-xs text-mute">{preview.url}</span>
        <span className="text-[17px] leading-snug text-[#1a0dab]">{preview.title}</span>
        <span className="text-[13px] leading-5 text-ink-2">{preview.description}</span>
        <figcaption className="mt-1 text-xs text-mute">Preview only. Search engines choose their own wording and may show something different.</figcaption>
      </figure>
      <Counter id={`${base}-title`} label="Search title" value={form.title} max={taxonomySeoLimits.title} ideal={seoLengths.title - brandSuffix.length}
        hint={`Shown in the browser tab and as the blue link. “${brandSuffix.trim()}” is added automatically. Lead with what shoppers search for, for example “Shampoo Online in UAE”.`}>
        <input id={`${base}-title`} className={inputClass} value={form.title} maxLength={taxonomySeoLimits.title} placeholder={generated.title} aria-describedby={`${base}-title-hint`} onChange={event => set('title')(event.target.value)} />
      </Counter>
      <Counter id={`${base}-description`} label="Meta description" value={form.description} max={taxonomySeoLimits.description} ideal={seoLengths.description}
        hint="One or two sentences under the link. Say what is here and why shop with Al Mina: local pharmacy, delivery in Ras Al Khaimah and the UAE.">
        <textarea id={`${base}-description`} className={textareaClass} rows={3} value={form.description} maxLength={taxonomySeoLimits.description} placeholder={generated.description} aria-describedby={`${base}-description-hint`} onChange={event => set('description')(event.target.value)} />
      </Counter>
      <Counter id={`${base}-h1`} label="Page heading (H1)" value={form.h1} max={taxonomySeoLimits.h1}
        hint="The large heading on the page, English only. Keep it close to the category name. Arabic shoppers see the Arabic name.">
        <input id={`${base}-h1`} className={inputClass} value={form.h1} maxLength={taxonomySeoLimits.h1} placeholder={generated.h1} aria-describedby={`${base}-h1-hint`} onChange={event => set('h1')(event.target.value)} />
      </Counter>
      <Counter id={`${base}-body`} label="Page text" value={form.body} max={taxonomySeoLimits.body}
        hint="Helpful guidance shown under the products: how to choose, what is stocked, delivery. Blank line starts a new paragraph; “## Heading” makes a heading; lines starting “- ” make a list; [words](/categories/…) links to another shop page. No HTML. Write only what is true: no medical claims.">
        <textarea id={`${base}-body`} className={`${textareaClass} min-h-48`} rows={9} value={form.body} maxLength={taxonomySeoLimits.body} aria-describedby={`${base}-body-hint`} onChange={event => set('body')(event.target.value)} />
      </Counter>
      <DialogActions pending={pending} error={error} submit="Save search copy" onCancel={onClose} />
    </form>
  </CategoryDialog>;
}
