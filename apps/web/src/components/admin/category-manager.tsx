'use client';
/* eslint-disable @next/next/no-img-element -- 40 px thumbnails served by storage with a size transformation. */
import { useId, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, CameraIcon, ChevronRightIcon, EllipsisHorizontalIcon, PlusIcon, RectangleGroupIcon } from '@heroicons/react/24/outline';
import type { MainCategory, Subcategory, Taxonomy, TaxonomyLevel, TaxonomySeo } from '@almina/contracts';
import { adminRequest } from './controls';
import { useConfirm } from './confirm-dialog';
import { Badge, Card, EmptyState, PageHeader, buttonVariants } from './ui';
import { Button } from './shadcn/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './shadcn/dropdown-menu';
import { CategoryDialog, DialogActions, SelectField, TextField, createRecord } from './category-dialog';
import { StarterTreeDialog } from './starter-tree-dialog';
import { CategorySeoDialog } from './category-seo-dialog';
import Link from '../app-link';
import { uploadArtwork } from '../../lib/admin/artwork-upload';
import { adminGroups, type AdminSection } from '../../lib/admin/taxonomy-options';

/** Thumbnail addresses by record id: a main category's `icon` and `banner`, otherwise the record's picture. */
export type CategoryPictures = Record<string, string>;
type Editing = { level: 'main'; record?: MainCategory | undefined } | { level: 'section'; record?: AdminSection | undefined; parent: string }
  | { level: 'subcategory'; record?: Subcategory | undefined; parent: string };
const levelName: Record<TaxonomyLevel, string> = { main: 'main category', section: 'section', subcategory: 'subcategory' };
const count = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString('en-AE')} ${value === 1 ? one : many}`;
const productsHref = (category: string, subcategory?: string) => `/admin/products?category=${category}${subcategory ? `&subcategory=${subcategory}` : ''}`;
const newProductHref = (category: string, subcategory?: string) => `/admin/products/new?category=${category}${subcategory ? `&subcategory=${subcategory}` : ''}`;

/** The record's picture, and the quickest way to add or change it. */
function Thumb({ src, name, onEdit }: { src: string | undefined; name: string; onEdit: () => void }) {
  const label = `${src ? 'Change' : 'Add'} picture for ${name}`;
  return <button type="button" aria-label={label} title={label} onClick={onEdit}
    className={`relative grid size-11 shrink-0 place-items-center rounded-lg border p-0 outline-0 hover:bg-line focus-visible:outline-2 focus-visible:outline-ink ${src ? '!border-transparent bg-fill' : 'border-dashed !border-line-strong bg-soft text-mute'}`}>
    {src ? <img src={src} alt="" width={40} height={40} loading="lazy" className="size-10 rounded-lg object-cover" /> : <CameraIcon className="size-5" aria-hidden="true" />}
  </button>;
}

function PictureField({ label, hint, current, onRemove, onChoose }: { label: string; hint: string; current: string | undefined; onRemove?: (() => void) | undefined; onChoose: (file: File | null) => void }) {
  const id = useId();
  return <div className="grid gap-1.5">
    <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
    {current ? <div className="flex items-center gap-3"><img src={current} alt={`Current ${label.toLowerCase()}`} className="h-12 max-w-48 rounded-lg bg-fill object-cover" />
      {onRemove ? <Button variant="ghost" size="sm" onClick={onRemove}>Remove picture</Button> : null}</div> : null}
    <input id={id} type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-describedby={`${id}-hint`} onChange={event => onChoose(event.target.files?.[0] ?? null)} className="text-[13px] text-ink-2" />
    <p id={`${id}-hint`} className="m-0 text-xs text-mute">{hint}</p>
  </div>;
}

/** Create or edit one record at any level. A picture chosen while creating is added as soon as the record exists. */
function EditDialog({ editing, taxonomy, pictures, onClose }: { editing: Editing; taxonomy: Taxonomy; pictures: CategoryPictures; onClose: () => void }) {
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const { level, record } = editing;
  const [name, setName] = useState(record?.name ?? '');
  const [nameAr, setNameAr] = useState(record?.nameAr ?? '');
  const [parent, setParent] = useState(editing.level === 'main' ? '' : editing.parent);
  const [files, setFiles] = useState<{ picture?: File | null; banner?: File | null }>({});
  // Set once the record exists, so retrying a failed picture never creates a second record.
  const [saved, setSaved] = useState(record?._id ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const collection = level === 'main' ? 'taxonomy/main-categories' : level === 'section' ? 'taxonomy/sections' : 'taxonomy/subcategories';

  async function submit() {
    if (!name.trim()) { setError('Enter the English name.'); return; }
    setPending(true); setError('');
    let id = saved, created = false;
    try {
      if (!id) {
        id = await createRecord(collection, { name: name.trim(), ...(nameAr.trim() ? { nameAr: nameAr.trim() } : {}),
          ...(level === 'section' && parent ? { mainCategory: parent } : {}), ...(level === 'subcategory' ? { category: parent } : {}) });
        setSaved(id); created = true;
      } else {
        await adminRequest(`${collection}/${id}`, 'PUT', { name: name.trim(), nameAr: nameAr.trim(),
          ...(level === 'section' ? { mainCategory: parent } : {}), ...(level === 'subcategory' ? { category: parent } : {}) });
      }
      try {
        if (files.picture) {
          if (level === 'section') await uploadArtwork('category', [files.picture], { categoryId: id });
          else await uploadArtwork(level === 'main' ? 'main-category-icon' : 'subcategory', [files.picture], { targetId: id });
          setFiles(previous => ({ ...previous, picture: null }));
        }
        if (files.banner) { await uploadArtwork('main-category-banner', [files.banner], { targetId: id }); setFiles(previous => ({ ...previous, banner: null })); }
      } catch (failure) {
        router.refresh();
        throw new Error(`${created ? 'Added' : 'Saved'}, but the picture was not: ${failure instanceof Error ? failure.message : 'upload failed.'} Select Save to try again.`);
      }
      toast.success(`${name.trim()} saved`); router.refresh(); onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The category could not be saved.'); }
    finally { setPending(false); }
  }
  async function remove(slot: 'icon' | 'banner' | 'tile') {
    if (!(await ask('The shop shows a product photo or an icon instead. The stored file is kept.', { action: 'Remove picture', danger: true }))) return;
    try {
      await adminRequest('taxonomy/images/remove', 'POST', { level: level === 'main' ? 'main' : 'subcategory', id: saved, slot });
      toast.success('Picture removed'); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The picture could not be removed.'); }
  }
  const mains = [{ value: '', label: 'No main category' }, ...taxonomy.mainCategories.map(item => ({ value: item._id, label: item.disabled ? `${item.name} (hidden)` : item.name }))];
  const sections = adminGroups(taxonomy).flatMap(group => group.sections.map(item => ({ value: item._id, label: group.main ? `${group.main.name} › ${item.name}` : item.name })));
  const occupied = level === 'subcategory' && Boolean(record && 'productCount' in record && record.productCount);
  return <CategoryDialog open onClose={onClose} title={`${record ? 'Edit' : 'Add'} ${levelName[level]}`}
    description={level === 'main' ? 'The top level shoppers choose from, for example Beauty Care. It groups sections.' : level === 'section' ? 'A group of products, for example Hair Care. Coupons and wholesale access are set on sections.' : 'The most precise level, for example Shampoo.'}>
    {dialog}
    <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <TextField label="Name (English)" value={name} onChange={setName} required {...(record ? { hint: 'Renaming keeps every product in place. The page address changes to match the new name, and the old address redirects to it, so shared links keep working. Catalogue imports match sections by name.' } : {})} />
      <TextField label="Name (Arabic)" value={nameAr} onChange={setNameAr} arabic hint="Shown to Arabic shoppers. Leave empty to show the English name." />
      {level === 'section' ? <SelectField label="Main category" value={parent} onChange={setParent} options={mains} /> : null}
      {level === 'subcategory' ? occupied ? <p className="m-0 text-xs text-mute">To move this subcategory to another section, first move its products out.</p>
        : <SelectField label="Section" value={parent} onChange={setParent} options={sections} /> : null}
      {level === 'main' ? <>
        <PictureField label="Icon" hint="A square picture on a plain background, shown in the category rail." current={pictures[`${saved}:icon`]} onRemove={() => void remove('icon')} onChoose={picture => setFiles(previous => ({ ...previous, picture }))} />
        <PictureField label="Banner" hint="A wide picture, four times as wide as tall (1600 × 400). Leave words out: the shop writes the name in the shopper’s language." current={pictures[`${saved}:banner`]} onRemove={() => void remove('banner')} onChoose={banner => setFiles(previous => ({ ...previous, banner }))} />
      </> : <PictureField label="Picture" hint="A square picture of one typical product on a plain background. Without one, the shop uses a product photo." current={pictures[saved]}
        onRemove={level === 'subcategory' ? () => void remove('tile') : undefined} onChoose={picture => setFiles(previous => ({ ...previous, picture }))} />}
      <DialogActions pending={pending} error={error} submit={saved ? 'Save' : `Add ${levelName[level]}`} onCancel={onClose} />
    </form>
  </CategoryDialog>;
}

function Menu({ name, children }: { name: string; children: ReactNode }) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`More actions for ${name}`}><EllipsisHorizontalIcon className="size-[18px]" aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end">{children}</DropdownMenuContent>
  </DropdownMenu>;
}

export function CategoryManager({ taxonomy, pictures, createSection = false }: { taxonomy: Taxonomy; pictures: CategoryPictures; createSection?: boolean }) {
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const [editing, setEditing] = useState<Editing | null>(createSection ? { level: 'section', parent: '' } : null);
  const [open, setOpen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [starter, setStarter] = useState(false);
  const [seoFor, setSeoFor] = useState<{ level: TaxonomyLevel; id: string; name: string; parent?: string | undefined; seo: TaxonomySeo | undefined } | null>(null);
  const groups = adminGroups(taxonomy);

  async function run(done: string, request: () => Promise<unknown>) {
    setBusy(true);
    try { await request(); toast.success(done); router.refresh(); }
    catch (failure) { toast.error(failure instanceof Error ? failure.message : 'The change could not be saved.'); }
    finally { setBusy(false); }
  }
  const move = (level: TaxonomyLevel, parent: string, ids: string[], index: number, step: -1 | 1, name: string) => {
    const next = [...ids]; [next[index], next[index + step]] = [next[index + step]!, next[index]!];
    void run(`${name} moved`, () => adminRequest('taxonomy/order', 'PUT', { level, ids: next, ...(level === 'main' ? {} : { parent }) }));
  };
  async function toggleMain(main: MainCategory) {
    const hide = main.disabled !== true;
    if (hide && !(await ask(`${main.name} leaves the shop, and so do its ${count(main.sectionCount ?? 0, 'section')} and their products, until you show it again.`, { action: 'Hide', danger: true }))) return;
    void run(hide ? `${main.name} hidden` : `${main.name} is visible`, () => adminRequest(`taxonomy/main-categories/${main._id}`, 'PUT', { hidden: hide }));
  }
  async function toggleSection(section: AdminSection) {
    const hide = section.disabled !== true;
    if (hide && !(await ask(`${section.name} and its ${count(section.productCount ?? 0, 'product')} leave the shop until you show it again.`, { action: 'Hide', danger: true }))) return;
    void run(hide ? `${section.name} hidden` : `${section.name} is visible`, () => adminRequest(`category/disable/${section._id}`, 'PUT'));
  }
  async function toggleSubcategory(item: Subcategory) {
    const hide = item.disabled !== true;
    if (hide && !(await ask(`The ${item.name} page and tile leave the shop. Its products stay on sale and listed in the section.`, { action: 'Hide' }))) return;
    void run(hide ? `${item.name} hidden` : `${item.name} is visible`, () => adminRequest(`taxonomy/subcategories/${item._id}`, 'PUT', { hidden: hide }));
  }
  async function archive(path: string, name: string, message: string) {
    if (await ask(message, { action: 'Archive', danger: true })) void run(`${name} archived`, () => adminRequest(path, 'DELETE'));
  }
  function arrows(level: TaxonomyLevel, parent: string, ids: string[], index: number, name: string) {
    return <span className="flex shrink-0">
      <Button variant="ghost" size="icon" disabled={busy || index === 0} aria-label={`Move ${name} up`} onClick={() => move(level, parent, ids, index, -1, name)}><ArrowUpIcon className="size-4" aria-hidden="true" /></Button>
      <Button variant="ghost" size="icon" disabled={busy || index === ids.length - 1} aria-label={`Move ${name} down`} onClick={() => move(level, parent, ids, index, 1, name)}><ArrowDownIcon className="size-4" aria-hidden="true" /></Button>
    </span>;
  }
  // Only the exception is marked: everything without this label is on sale.
  const availability = (hidden: boolean | undefined) => hidden ? <Badge tone="neutral">Hidden</Badge> : null;
  const arabic = (value: string | undefined) => value ? <span dir="rtl" lang="ar">{value}</span> : <span className="text-warn">No Arabic name</span>;

  function sectionRow(section: AdminSection, index: number, ids: string[], parent: string) {
    const expanded = open.includes(section._id), subIds = section.subcategories.map(item => item._id);
    return <li key={section._id} className="border-t border-line first:border-t-0">
      <div role="group" aria-label={section.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
        <Button variant="ghost" size="icon" aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} subcategories of ${section.name}`}
          onClick={() => setOpen(list => expanded ? list.filter(id => id !== section._id) : [...list, section._id])}>
          {expanded ? <ChevronDownIcon className="size-4" aria-hidden="true" /> : <ChevronRightIcon className="size-4" aria-hidden="true" />}
        </Button>
        <Thumb src={pictures[section._id]} name={section.name} onEdit={() => setEditing({ level: 'section', record: section, parent: section.mainCategory ?? '' })} />
        <span className="grid min-w-0 flex-1 basis-40">
          <Link className="truncate font-medium text-ink no-underline hover:underline" href={productsHref(section._id)}>{section.name}</Link>
          <span className="flex flex-wrap gap-x-2 text-xs text-mute">{arabic(section.nameAr)}<span>· {count(section.productCount ?? 0, 'product')} · {count(section.subcategories.length, 'subcategory', 'subcategories')}</span>{section.subcategories.length && section.unassignedCount ? <Link className="font-medium text-warn underline" href={`${productsHref(section._id)}&subcategory=none`}>· {count(section.unassignedCount, 'product')} without a subcategory</Link> : null}{section.mainCategory && !section.productCount ? <span className="text-warn">· Appears in menus once a live product is in it</span> : null}</span>
        </span>
        <span className="flex items-center gap-1 max-sm:w-full max-sm:justify-end">
          {availability(section.disabled)}
          {arrows('section', parent, ids, index, section.name)}
          <Button variant="outline" size="sm" aria-label={`Add subcategory to ${section.name}`} onClick={() => { setOpen(list => [...list, section._id]); setEditing({ level: 'subcategory', parent: section._id }); }}><PlusIcon className="size-4" aria-hidden="true" />Subcategory</Button>
          <Menu name={section.name}>
            <DropdownMenuItem onSelect={() => setEditing({ level: 'section', record: section, parent: section.mainCategory ?? '' })}>Edit {section.name}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setSeoFor({ level: 'section', id: section._id, name: section.name, seo: section.seo })}>Search copy (SEO) for {section.name}</DropdownMenuItem>
            <DropdownMenuItem asChild><Link href={productsHref(section._id)}>View products in {section.name}</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href={newProductHref(section._id)}>Create product in {section.name}</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href={`${productsHref(section._id)}&filter=missing-photo`}>Add missing photos</Link></DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void toggleSection(section)}>{section.disabled ? 'Show in shop' : 'Hide from shop'}</DropdownMenuItem>
            <DropdownMenuItem variant="danger" onSelect={() => void archive(`category/${section._id}`, section.name, 'Archive this section? It and its products leave the shop. Products, history and pictures are retained.')}>Archive section</DropdownMenuItem>
          </Menu>
        </span>
      </div>
      {expanded ? <ul aria-label={`Subcategories of ${section.name}`} className="m-0 mb-3 ml-4 list-none border-l border-line p-0 pl-4 sm:ml-12">
        {section.subcategories.map((item, position) => <li key={item._id}><div role="group" aria-label={item.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <Thumb src={pictures[item._id]} name={item.name} onEdit={() => setEditing({ level: 'subcategory', record: item, parent: section._id })} />
          <span className="grid min-w-0 flex-1 basis-40">
            <Link className="truncate text-[13px] font-medium text-ink no-underline hover:underline" href={productsHref(section._id, item._id)}>{item.name}</Link>
            <span className="flex flex-wrap gap-x-2 text-xs text-mute">{arabic(item.nameAr)}<span>· {count(item.productCount ?? 0, 'product')}</span>{item.productCount ? null : <span className="text-warn">· Appears in the shop once a live product is in it</span>}</span>
          </span>
          <span className="flex items-center gap-1 max-sm:w-full max-sm:justify-end">
            {availability(item.disabled)}
            {arrows('subcategory', section._id, subIds, position, item.name)}
            <Menu name={item.name}>
              <DropdownMenuItem onSelect={() => setEditing({ level: 'subcategory', record: item, parent: section._id })}>Edit {item.name}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setSeoFor({ level: 'subcategory', id: item._id, name: item.name, parent: section.name, seo: item.seo })}>Search copy (SEO) for {item.name}</DropdownMenuItem>
              <DropdownMenuItem asChild><Link href={productsHref(section._id, item._id)}>View products in {item.name}</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href={newProductHref(section._id, item._id)}>Create product in {item.name}</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void toggleSubcategory(item)}>{item.disabled ? 'Show in shop' : 'Hide from shop'}</DropdownMenuItem>
              <DropdownMenuItem variant="danger" onSelect={() => void archive(`taxonomy/subcategories/${item._id}`, item.name, 'Archive this subcategory? This works only when no product is placed in it.')}>Archive subcategory</DropdownMenuItem>
            </Menu>
          </span>
        </div></li>)}
        {!section.subcategories.length ? <li className="py-2 text-[13px] text-mute">No subcategories yet. Products are listed directly in the section.</li>
          : <li className="pt-1 text-xs text-mute"><Link className="font-medium text-ink underline" href={`${productsHref(section._id)}&subcategory=none`}>Place products that have no subcategory</Link></li>}
      </ul> : null}
    </li>;
  }

  const mainIds = taxonomy.mainCategories.map(main => main._id);
  return <>
    {dialog}
    {editing ? <EditDialog key={`${editing.level}:${editing.record?._id ?? 'new'}`} editing={editing} taxonomy={taxonomy} pictures={pictures} onClose={() => setEditing(null)} /> : null}
    {/* Stays open through its own refreshes, although the offer ends with the last step. */}
    {starter ? <StarterTreeDialog onClose={() => setStarter(false)} /> : null}
    {seoFor ? <CategorySeoDialog key={seoFor.id} {...seoFor} onClose={() => setSeoFor(null)} /> : null}
    <PageHeader title="Categories" description="Main categories group sections, and sections hold subcategories. Products are placed in a section or one of its subcategories."
      actions={<>
        {taxonomy.starterAvailable ? <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={() => setStarter(true)}>Add starter categories</button> : null}
        <Link className={buttonVariants({ variant: 'outline' })} href="/admin/products?subcategory=none">Products without a subcategory</Link>
        <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={() => setEditing({ level: 'section', parent: '' })}>Add section</button>
        <button type="button" className={buttonVariants({ variant: 'primary' })} onClick={() => setEditing({ level: 'main' })}><PlusIcon className="size-4" aria-hidden="true" />Add main category</button>
      </>} />
    <p className="m-0 mb-3 text-[13px] text-mute" role="status">{count(taxonomy.mainCategories.length, 'main category', 'main categories')} · {count(taxonomy.sections.length, 'section')} · {count(taxonomy.subcategories.length, 'subcategory', 'subcategories')}</p>
    <p className="m-0 mb-3 text-[13px] text-mute">To add a picture, select the square beside a name. Main categories also take a wide banner. Until then the shop uses a product photo or an icon.</p>
    <div className="grid gap-4">
      {groups.map((group, index) => {
        const main = group.main, ids = group.sections.map(section => section._id);
        if (!main && !group.sections.length && taxonomy.mainCategories.length) return null;
        return <Card key={main?._id ?? 'unplaced'}>
          <section aria-label={main?.name ?? 'Not in a main category'}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {main ? <Thumb src={pictures[`${main._id}:icon`]} name={main.name} onEdit={() => setEditing({ level: 'main', record: main })} /> : null}
              <div className="min-w-0 flex-1 basis-48">
                <h2 className="m-0 text-base font-semibold">{main?.name ?? 'Not in a main category'}</h2>
                <p className="m-0 flex flex-wrap gap-x-2 text-xs text-mute">{main ? <>{arabic(main.nameAr)}<span>· {count(group.sections.length, 'section')}</span>{!group.sections.length ? <span className="text-warn">· Not shown in the shop until it has a section</span> : null}</>
                  : <span>{taxonomy.mainCategories.length ? 'These sections are listed under “More” in the shop. Edit one to place it.' : 'Until you add a main category, the shop keeps showing one flat list of these.'}</span>}</p>
              </div>
              {main ? <span className="flex items-center gap-1 max-sm:w-full max-sm:justify-end">
                {availability(main.disabled)}
                {arrows('main', '', mainIds, index, main.name)}
                <Button variant="outline" size="sm" aria-label={`Add section to ${main.name}`} onClick={() => setEditing({ level: 'section', parent: main._id })}><PlusIcon className="size-4" aria-hidden="true" />Section</Button>
                <Menu name={main.name}>
                  <DropdownMenuItem onSelect={() => setEditing({ level: 'main', record: main })}>Edit {main.name}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSeoFor({ level: 'main', id: main._id, name: main.name, seo: main.seo })}>Search copy (SEO) for {main.name}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void toggleMain(main)}>{main.disabled ? 'Show in shop' : 'Hide from shop'}</DropdownMenuItem>
                  <DropdownMenuItem variant="danger" onSelect={() => void archive(`taxonomy/main-categories/${main._id}`, main.name, 'Archive this main category? This works only when no section is in it.')}>Archive main category</DropdownMenuItem>
                </Menu>
              </span> : null}
            </div>
            {main ? pictures[`${main._id}:banner`]
              ? <button type="button" aria-label={`Change banner for ${main.name}`} onClick={() => setEditing({ level: 'main', record: main })} className="mt-3 block w-full max-w-sm overflow-hidden rounded-lg border-0 bg-fill p-0 outline-0 focus-visible:outline-2 focus-visible:outline-ink"><img src={pictures[`${main._id}:banner`]} alt="" width={384} height={96} loading="lazy" className="block aspect-[4/1] w-full object-cover" /></button>
              : <button type="button" aria-label={`Add banner for ${main.name}`} onClick={() => setEditing({ level: 'main', record: main })} className={`${buttonVariants({ variant: 'outline', size: 'sm' })} mt-3`}><CameraIcon className="size-4" aria-hidden="true" />Add banner</button> : null}
            {group.sections.length ? <ul className="m-0 mt-3 list-none border-t border-line p-0">{group.sections.map((section, position) => sectionRow(section, position, ids, main?._id ?? ''))}</ul> : null}
          </section>
        </Card>;
      })}
      {!taxonomy.sections.length && !taxonomy.mainCategories.length ? <EmptyState icon={<RectangleGroupIcon />} title="No categories yet">Add a main category, then the sections inside it.</EmptyState> : null}
    </div>
  </>;
}
