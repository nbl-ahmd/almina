"use client";
import { useAdminPaths } from './paths';
import { buttonVariants, inputClass, selectClass, textareaClass } from './shadcn/styles';
import { ProductAudienceFields, type ProductAudience } from "./product-audience";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { SwitchRow } from "./kit";
import { OfferField } from "./offer-field";
import { BarcodeField } from "./barcode-field";
import { ProductVatProvider, VatPriceFields, VatSwitch, type ProductVatSetup } from "./product-vat";
import { PendingPhotosContext } from "./photo-context";
import { uploadWithReceipt } from '../../lib/admin/photo-upload';
import { uploadArtwork } from '../../lib/admin/artwork-upload';
import { Combobox, type ComboOption } from "./shadcn/combobox";
import { createCategory, loadBrands, rememberBrand } from "../../lib/admin/catalogue-options";
import { artworkShapeWarning, type ArtworkSize } from "../../lib/storefront/artwork";
import { ProductChannels, WholesalePrices, useProductTrade, productTradeTerms, type TradeTerms } from './product-pricing';
import { wholesaleRequest } from '../wholesale/request';
import { useRouter } from "next/navigation";
import Link from './link';
import { CloudArrowUpIcon } from "@heroicons/react/24/outline";
import { adminRequest } from "./controls";
import { useConfirm } from "./confirm-dialog";
import { Button } from "./shadcn/button";
import { whatsappRetryKey } from '../../lib/admin/whatsapp-retry';
import { readCatalogueContext, type CatalogueContext, type ProductPlacement, type Taxonomy } from '@almina/contracts';
import { CategoryPicker } from './category-picker';
import { RichTextField } from './rich-text-field';
import { PlacementsPicker } from './placements-picker';
import { editorHref, listHref } from '../../lib/admin/catalogue-links';
import { nextInQueue, setProductLive } from '../../lib/admin/catalogue-client';

export type FieldKind =
  | "text"
  | "number"
  | "password"
  | "date"
  | "url"
  | "email"
  | "search"
  | "textarea"
  | "richtext"
  | "select"
  | "segmented"
  | "toggle"
  | "tags"
  | "combobox"
  | "category"
  | "placements"
  | "offer"
  | "vat-price"
  | "barcode"
  | "file"
  | "hidden";

export type Field = {
  name: string;
  label: string;
  type?: string;
  kind?: FieldKind;
  required?: boolean;
  value?: string | undefined;
  options?: { value: string; label: string }[];
  multiple?: boolean;
  min?: number | string;
  max?: number | string;
  step?: string;
  hint?: string;
  section?: string;
  sectionDescription?: string;
  advanced?: boolean;
  span?: "full" | "half";
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  rows?: number;
  /** Category picker: the hierarchy, the saved subcategory and the name shown if the saved category is unavailable. */
  taxonomy?: Taxonomy;
  subcategory?: string | undefined;
  /** Placements picker: the extra places the product is saved in. */
  placements?: ProductPlacement[];
  /** Combobox: "brand" or "category" lets the admin add a missing value from the dropdown. */
  creatable?: "brand" | "category";
  accept?: string;
  disabled?: boolean;
  /** File fields: the fixed storefront frame the image fills; a differently shaped file gets a warning before upload. */
  frame?: ArtworkSize;
};

function isBooleanOptions(field: Field) {
  if (!field.options || field.options.length !== 2) return false;
  const values = field.options.map((option) => option.value).sort();
  return values[0] === "false" && values[1] === "true";
}

function resolveKind(field: Field): FieldKind {
  if (field.kind) return field.kind;
  if (field.type === "hidden") return "hidden";
  if (field.type === "file") return "file";
  if (field.type === "richtext") return "richtext";
  if (field.type === "textarea") return "textarea";
  if (field.options) return isBooleanOptions(field) ? "toggle" : "select";
  if (field.type === "password") return "password";
  if (field.type === "number") return "number";
  if (field.type === "date") return "date";
  if (field.type === "url") return "url";
  if (field.type === "email") return "email";
  if (field.type === "search") return "search";
  return "text";
}

function isWide(field: Field, kind: FieldKind) {
  if (field.span === "full") return true;
  if (field.span === "half") return false;
  return kind === "textarea" || kind === "richtext" || kind === "file" || kind === "tags";
}

function FieldShell({
  id,
  label,
  hint,
  required,
  wide,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: string | undefined;
  required?: boolean | undefined;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`grid min-w-0 content-start gap-1.5${wide ? " sm:col-span-2" : ""}`}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink">
        <span>
          {label}
          {required ? (
            <span className="font-normal text-mute" aria-hidden="true">
              {' '}· required
            </span>
          ) : null}
        </span>
      </label>
      {children}
      {hint ? (
        <p className="m-0 text-xs text-mute" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function ToggleField({
  id,
  field,
}: {
  id: string;
  field: Field;
}) {
  const [on, setOn] = useState(field.value === "true");
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <input type="hidden" name={field.name} value={on ? "true" : "false"} />
      <SwitchRow checked={on} onCheckedChange={setOn} title={field.label} hint={field.hint} ariaLabel={field.label} />
      {!field.hint ? null : <span className="sr-only" id={`${id}-hint`}>{field.hint}</span>}
    </div>
  );
}

function SegmentedField({
  id,
  field,
  kind,
}: {
  id: string;
  field: Field;
  kind: FieldKind;
}) {
  const options = field.options ?? [];
  return (
    <fieldset className={`m-0 grid min-w-0 content-start gap-1.5 border-0 p-0${isWide(field, kind) ? " sm:col-span-2" : ""}`}>
      <legend className="text-[13px] font-medium text-ink">
        {field.label}
        {field.required ? (
          <span className="font-normal text-mute" aria-hidden="true">
            {' '}· required
          </span>
        ) : null}
      </legend>
      <div className="flex flex-wrap gap-2 [&_label]:inline-flex [&_label]:cursor-pointer [&_label]:items-center [&_label]:gap-2 [&_label]:rounded-lg [&_label]:border [&_label]:border-line-strong [&_label]:bg-surface [&_label]:px-4 [&_label]:py-2.5 [&_label]:text-[13px] [&_label:has(:checked)]:border-ink [&_label:has(:checked)]:bg-fill [&_label:has(:checked)]:font-medium">
        {options.map((option) => {
          const optionId = `${id}-${option.value || "none"}`;
          return (
            <label key={option.value} htmlFor={optionId}>
              <input
                id={optionId}
                type="radio"
                name={field.name}
                value={option.value}
                defaultChecked={field.value === option.value}
                required={field.required}
                disabled={field.disabled}
              />
              {option.label}
            </label>
          );
        })}
      </div>
      {field.hint ? (
        <p className="m-0 text-xs text-mute" id={`${id}-hint`}>
          {field.hint}
        </p>
      ) : null}
    </fieldset>
  );
}

function TagsField({ id, field }: { id: string; field: Field }) {
  const [value, setValue] = useState(field.value && field.value !== "—" ? field.value : "");
  const tags = value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const update = (next: string[]) => setValue(next.join(", "));
  return (
    <div className="grid min-w-0 content-start gap-1.5 sm:col-span-2">
      <label htmlFor={id} className="text-[13px] font-medium text-ink">
        {field.label}
        {field.required ? (
          <span className="font-normal text-mute" aria-hidden="true">
            {' '}· required
          </span>
        ) : null}
      </label>
      <div className="grid gap-2">
        {tags.length ? (
          <span className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span className="inline-flex items-center gap-1 rounded-lg bg-fill px-3 py-1 text-xs font-medium" key={tag}>
                {tag}
                <button className={buttonVariants({ variant: "default" })}
                  type="button"
                  aria-label={`Remove ${tag}`}
                  onClick={() => update(tags.filter((value) => value !== tag))}
                >
                  ×
                </button>
              </span>
            ))}
          </span>
        ) : null}
        <input className={inputClass}
          id={id}
          name={field.name}
          value={value}
          maxLength={500}
          placeholder={field.placeholder}
          aria-label={field.label}
          aria-describedby={field.hint ? `${id}-hint` : undefined}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => update(tags)}
        />
      </div>
      {field.hint ? (
        <p className="m-0 text-xs text-mute" id={`${id}-hint`}>
          {field.hint}
        </p>
      ) : null}
    </div>
  );
}

function FileField({ id, field }: { id: string; field: Field }) {
  const [shape, setShape] = useState('');
  async function check(file: File | undefined) {
    setShape('');
    if (!field.frame || !file) return;
    try {
      const picture = await createImageBitmap(file);
      setShape(artworkShapeWarning(picture, field.frame) ?? '');
      picture.close();
    } catch { /* An unreadable file is rejected by the server. */ }
  }
  return (
    <div className="grid min-w-0 gap-1.5 sm:col-span-2">
    <label htmlFor={id} className="flex min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-lg border-2 border-dashed border-line-strong bg-soft p-4 hover:bg-fill">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-fill [&>svg]:size-5" aria-hidden="true">
        <CloudArrowUpIcon />
      </span>
      <span className="grid min-w-0 text-[13px] [&>strong]:font-semibold [&>span]:text-xs [&>span]:text-mute">
        <strong>{field.label}</strong>
        <span>{field.hint ?? "PNG, JPG, WebP or CSV · up to 3 MB"}</span>
      </span>
      <input
        id={id}
        name={field.name}
        type="file" className="ml-auto min-w-0 max-w-[45%] text-xs text-mute"
        multiple={field.multiple}
        required={field.required}
        disabled={field.disabled}
        aria-label={field.label}
        accept={field.accept ?? (field.name === "file" ? ".csv,text/csv" : "image/jpeg,image/png,image/webp,image/avif")}
        onChange={(event) => void check(event.target.files?.[0])}
      />
    </label>
    {shape ? <p role="status" className="m-0 rounded-lg bg-warn-soft p-2 text-xs text-warn">{shape}</p> : null}
    </div>
  );
}

function ComboField({ id, field }: { id: string; field: Field }) {
  const [value, setValue] = useState(field.value ?? '');
  const [brands, setBrands] = useState<string[] | null>(null);
  const [added, setAdded] = useState<ComboOption[]>([]);
  useEffect(() => { if (field.creatable === 'brand') void loadBrands().then(setBrands).catch(() => setBrands([])); }, [field.creatable]);
  const base: ComboOption[] = field.creatable === 'brand' ? (brands ?? []).map(brand => ({ value: brand, label: brand })) : (field.options ?? []).filter(option => option.value);
  const options = [...base, ...added.filter(item => !base.some(option => option.value === item.value))];
  if (value && !options.some(option => option.value === value)) options.push({ value, label: value });
  return (
    <FieldShell id={id} label={field.label} hint={field.hint} required={field.required} wide={isWide(field, 'combobox')}>
      <Combobox id={id} name={field.name} value={value} options={options} onValueChange={setValue} {...(field.required ? { required: true } : {})}
        placeholder={field.placeholder ?? `Select ${field.label.toLowerCase()}`} searchPlaceholder={`Search ${field.label.toLowerCase()}`}
        loading={field.creatable === 'brand' && brands === null} createNoun={field.creatable ?? 'item'}
        {...(field.creatable ? { onCreate: async (label: string) => {
          const created = field.creatable === 'brand' ? (rememberBrand(label), { value: label, label }) : await createCategory(label);
          setAdded(list => [...list, created]); return created;
        } } : {})} />
    </FieldShell>
  );
}

function renderField(field: Field) {
  if (field.kind === "offer") return <OfferField key={field.name} name={field.name} label={field.label} initial={field.value} />;
  if (field.kind === "barcode") return <BarcodeField key={field.name} name={field.name} label={field.label} hint={field.hint} />;
  if (field.kind === "vat-price") return <VatPriceFields key={field.name} saved={field.value ?? ""} />;
  if (field.kind === "combobox") return <ComboField key={field.name} id={`field-${field.name}`} field={field} />;
  if (field.kind === "placements" && field.taxonomy) return <PlacementsPicker key={field.name} id={`field-${field.name}`} label={field.label} taxonomy={field.taxonomy} placements={field.placements ?? []} />;
  if (field.kind === "category" && field.taxonomy) return <CategoryPicker key={field.name} id={`field-${field.name}`} label={field.label} taxonomy={field.taxonomy}
    category={field.value} subcategory={field.subcategory} fallbackLabel={field.options?.find(option => option.value === field.value)?.label} />;
  const id = `${field.name}-${Math.abs(hash(field.name + (field.label ?? "")))}`;
  const kind = resolveKind(field);
  if (kind === "hidden") {
    return <input key={field.name} type="hidden" name={field.name} defaultValue={field.value} />;
  }
  if (kind === "toggle") {
    return <ToggleField key={field.name} id={id} field={field} />;
  }
  if (kind === "segmented") {
    return <SegmentedField key={field.name} id={id} field={field} kind={kind} />;
  }
  if (kind === "tags") {
    return <TagsField key={field.name} id={id} field={field} />;
  }
  if (kind === "file") {
    return <FileField key={field.name} id={id} field={field} />;
  }

  const describedBy = field.hint ? `${id}-hint` : undefined;
  const common = {
    id,
    name: field.name,
    required: field.required,
    disabled: field.disabled,
    "aria-label": field.label,
    "aria-describedby": describedBy,
  };
  let control: ReactNode;
  if (kind === "select") {
    control = (
      <select className={selectClass} {...common} defaultValue={field.value}>
        {field.options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  } else if (kind === "richtext") {
    control = <RichTextField id={id} name={field.name} value={field.value} max={Number(field.max) || 4000} rows={field.rows ?? 5}
      required={field.required} label={field.label} describedBy={describedBy} placeholder={field.placeholder} />;
  } else if (kind === "textarea") {
    control = (
      <textarea className={textareaClass}
        {...common}
        defaultValue={field.value}
        rows={field.rows ?? 4}
        maxLength={4000}
        placeholder={field.placeholder}
      />
    );
  } else if (field.prefix || field.suffix) {
    control = (
      <div className="flex items-center overflow-hidden rounded-lg border border-line-strong bg-surface focus-within:ring-2 focus-within:ring-ink/80 [&_input]:rounded-none [&_input]:border-0 [&_input]:bg-transparent [&_input]:ring-0 [&_input]:focus-visible:ring-0">
        {field.prefix ? (
          <span className="shrink-0 whitespace-nowrap pl-3.5 text-[13px] text-mute">{field.prefix}</span>
        ) : null}
        <input className={inputClass}
          {...common}
          type={kind}
          defaultValue={field.value}
          min={field.min}
          max={field.max}
          step={field.step}
          placeholder={field.placeholder}
          maxLength={kind === "password" ? 72 : 500}
          autoComplete={kind === "password" ? "new-password" : undefined}
        />
        {field.suffix ? (
          <span className="shrink-0 whitespace-nowrap pr-3.5 text-[13px] text-mute">{field.suffix}</span>
        ) : null}
      </div>
    );
  } else {
    control = (
      <input className={inputClass}
        {...common}
        type={kind}
        defaultValue={field.value}
        min={field.min}
        max={field.max}
        step={field.step}
        placeholder={field.placeholder}
        maxLength={kind === "password" ? 72 : 500}
        autoComplete={kind === "password" ? "new-password" : undefined}
      />
    );
  }
  return (
    <FieldShell
      key={field.name}
      id={id}
      label={field.label}
      hint={field.hint}
      required={field.required}
      wide={isWide(field, kind)}
    >
      {control}
    </FieldShell>
  );
}

function hash(value: string) {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) | 0;
  }
  return result;
}

type Section = {
  title: string;
  description?: string;
  advanced: boolean;
  fields: Field[];
};

function groups(fields: Field[]): Section[] {
  const sections: Section[] = [];
  for (const field of fields) {
    if (resolveKind(field) === "hidden") continue;
    const title = field.section ?? "";
    const advanced = field.advanced === true;
    // Only the first field of a section carries its description; matching on it
    // as well would split one section into duplicates when the rest omit it.
    const existing = sections.find(
      (section) => section.title === title && section.advanced === advanced,
    );
    if (existing) {
      if (!existing.description && field.sectionDescription)
        existing.description = field.sectionDescription;
      existing.fields.push(field);
    } else
      sections.push({
        title,
        ...(field.sectionDescription ? { description: field.sectionDescription } : {}),
        advanced,
        fields: [field],
      });
  }
  return sections;
}

const keepPublishingKey = 'almina-editor-keep-publishing';
type SaveMode = 'save' | 'next' | 'another';
export function AdminForm({
  path,
  method = "POST",
  fields,
  label = "Save",
  multipart = false,
  confirm,
  productAudience,
  productVat,
  footerNote,
  productMedia,
  productChecks,
  publishDefault = true,
  productLive,
  pharmacyOff = false,
  queue,
  mediaRevision = 0,
  typeUnconfirmed = false,
  artwork,
}: {
  path: string;
  /** Chosen picture files go straight to storage; only their details are sent to the server. */
  artwork?: { kind: 'banner' | 'category' | 'poster'; files: string[]; categoryId?: string };
  method?: string;
  fields: Field[];
  label?: string;
  multipart?: boolean;
  confirm?: string;
  productAudience?: ProductAudience;
  /** Product editor: the saved VAT flag and the shop's VAT rule, for the switch and price fields. */
  productVat?: ProductVatSetup;
  footerNote?: ReactNode;
  productMedia?: ReactNode;
  productChecks?: ReactNode;
  /** Initial storefront visibility. Saving always publishes by default. */
  publishDefault?: boolean;
  /** Whether the saved record is currently live. Defaults to publishDefault. */
  productLive?: boolean;
  /** A pharmacy took this product off sale, so "publish the next ones too" leaves it off. */
  pharmacyOff?: boolean;
  /** Product editor: the list being worked through and, when the page could read it, the product that follows. */
  queue?: { context: CatalogueContext; nextId: string | null };
  /** Gallery revision of the product being edited, for uploading chosen photos with the save. */
  mediaRevision?: number;
  /** The saved product has no confirmed type: it is never filled in or published without a person choosing one. */
  typeUnconfirmed?: boolean;
}) {
  const { admin: adminHref } = useAdminPaths();
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const [saving, setPending] = useState(false);
  // A saved product stays locked until its fields have been rebuilt, so nothing typed in between is thrown away.
  const [refreshing, startRefresh] = useTransition();
  const pending = saving || refreshing;
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { if (message) toast.success(message); }, [message]);
  useEffect(() => {
    if (!path.startsWith('products')) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const submit = (mode: SaveMode) => { const button = formRef.current?.querySelector<HTMLButtonElement>(`button[data-mode="${mode}"]`); if (button && !button.disabled) formRef.current?.requestSubmit(button); };
      if (event.key.toLowerCase() === 's') { event.preventDefault(); submit('save'); }
      else if (event.key === 'Enter' && path !== 'products') { event.preventDefault(); submit('next'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [path]);
  const [version, setVersion] = useState(0);
  const productEditor = path === 'products' || path.startsWith('products/');
  const productId = productEditor && path !== 'products' ? path.split('/')[1] : undefined;
  // Opening the next product starts at its top, not where the previous one was scrolled to.
  useEffect(() => { if (productId) window.scrollTo({ top: 0 }); }, [productId]);
  const pricing = useProductTrade(productId, productAudience);
  const formRef = useRef<HTMLFormElement>(null);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  /** Existing photos that stay, in order; null until the gallery is edited. */
  const [keepPhotos, setKeepPhotos] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [stockChanged, setStockChanged] = useState(false);
  /** Where this person put the switch; null until they use it. Untouched, it follows the saved record, so a refresh after somebody
   *  else switched the product never leaves an old position behind that the next save would send as a choice. */
  const [publishChoice, setPublished] = useState<boolean | null>(null);
  const published = publishChoice ?? publishDefault;
  const [partialSave, setPartialSave] = useState<{ terms: TradeTerms; created: boolean } | null>(null);
  const sections = groups(fields);
  if (productEditor) sections.sort((a, b) => Number(a.advanced) - Number(b.advanced));
  const singleOpenSection = sections.length === 1 && !sections[0]!.title;
  const liveAtLoad = productLive ?? publishDefault;
  // Working through hidden products, an administrator can keep "publish" on for the following ones. It is an explicit
  // choice for this browser tab, shown beside the switch.
  const [keepPublishing, setKeepPublishing] = useState(false);
  const wasHidden = Boolean(productId) && !liveAtLoad;
  // Only a product that was hidden when it was opened: one that somebody hides meanwhile is not offered for publishing.
  const [openedHidden] = useState(wasHidden);
  const prescription = fields.find(field => field.name === 'productType')?.value === 'prescription';
  useEffect(() => {
    if (!openedHidden || pharmacyOff || prescription || typeUnconfirmed) return;
    let wanted = false;
    try { wanted = sessionStorage.getItem(keepPublishingKey) === '1'; } catch { /* private browsing */ }
    if (!wanted) return;
    const timer = window.setTimeout(() => { setKeepPublishing(true); setPublished(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [openedHidden, pharmacyOff, prescription, typeUnconfirmed]);
  function rememberPublishing(next: boolean) {
    setKeepPublishing(next);
    try { if (next) sessionStorage.setItem(keepPublishingKey, '1'); else sessionStorage.removeItem(keepPublishingKey); } catch { /* private browsing */ }
  }
  async function openNext(current: string) {
    const context = queue?.context ?? readCatalogueContext({});
    try {
      // The following product does not change when this one is saved, so the page's answer is used when it has one.
      const nextId = queue?.nextId ?? (await nextInQueue(current, context, seconds => toast.message(`Pausing ${seconds} seconds before opening the next product.`))).nextId;
      if (nextId) router.push(adminHref(editorHref(nextId, context)));
      else { toast.success('That was the last product in this list.'); router.push(adminHref(listHref(context))); }
    } catch (failure) {
      // The product is saved; only the lookup failed. Stay here with the button available.
      router.refresh();
      setError(`Saved. The next product could not be opened: ${failure instanceof Error ? failure.message : 'the request failed.'} Select Save & next again.`);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    // Which save button was used; pressing Enter in a field is a plain save.
    const mode = ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-mode') ?? 'save') as SaveMode;
    if (confirm && !(await ask(confirm, { action: label ?? 'Save' }))) return;
    if (partialSave) return;
    let terms: TradeTerms | undefined;
    if (productAudience) {
      try { terms = productTradeTerms(pricing.trade, productId ?? '000000000000000000000000'); }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Check channel prices.'); return; }
    }
    const data = new FormData(form);
    setPending(true);
    setError("");
    setMessage("");
    // Empty optional file parts must not masquerade as selected uploads.
    for (const [name, value] of data)
      if (value instanceof File && !value.size) data.delete(name);
    if (data.get("salePrice") === "") data.delete("salePrice");
    if (productEditor && !pricing.trade.retail) {
      for (const name of ['price', 'salePrice']) {
        const saved = fields.find(field => field.name === name)?.value;
        if (saved) data.set(name, saved);
        else if (name === 'price') data.set(name, '0');
      }
    }
    let publish = published;
    let downgraded = '';
    if (productEditor) {
      // The sale price is the source of truth; the store derives "on sale" from it.
      data.set('sale', data.get('salePrice') ? 'true' : 'false');
      if (!data.get('productType')) {
        if (!typeUnconfirmed) data.set('productType', 'general');
        else if (publish && !liveAtLoad) {
          setPending(false);
          setError('Choose the product type before publishing, or switch to Draft to save without one.');
          return;
        } else data.delete('productType');
      }
      const brand = String(data.get('brand') ?? '').trim();
      const category = String(data.get('category') ?? '').trim();
      const required = [!String(data.get('name') ?? '').trim() ? 'name' : '', !brand ? 'brand' : '', !category ? 'category' : '', data.get('price') === '' ? 'price' : '', data.get('stock') === '' ? 'stock' : ''].filter(Boolean);
      if (required.length && pricing.trade.retail) {
        setPending(false);
        setError(`Add ${required.join(', ')} to save.`);
        return;
      }
      if (publish) {
        // The server never publishes prescription items: save a draft instead of failing.
        if (data.get('productType') === 'prescription') { publish = false; downgraded = 'Prescription products cannot be sold online, so this was saved as a draft.'; }
      }
      if (publish) {
        data.set('contentReviewed', 'true');
        data.set('stockVerified', 'true');
        if (!data.get('saleUnit')) data.set('saleUnit', 'Each');
        // Adding photos is the admin's confirmation that they may be used.
        if (!data.get('imageRights')) data.set('imageRights', 'authorized');
      }
    }
    if (productEditor && (data.get('stockReason') === '' || !stockChanged)) data.delete('stockReason');
    const json: Record<string, unknown> = Object.fromEntries(data);
    if ("branchId" in json && json.branchId === "") json.branchId = null;
    if ("billamount" in json) json.billamount = Number(json.billamount);
    if ("cities" in json)
      json.cities = String(json.cities)
        .split(",")
        .map((city) => city.trim())
        .filter(Boolean);
    try {
      const isWhatsapp = ['whatsapp/text', 'whatsapp/s'].includes(path);
      const key = isWhatsapp ? await whatsappRetryKey(path, json) : undefined;
      const pictures = artwork ? artwork.files.map(name => data.get(name)).filter((value): value is File => value instanceof File) : [];
      const result = artwork && pictures.length
        ? await uploadArtwork(artwork.kind, pictures, {
          ...Object.fromEntries([...data].filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '' && !artwork.files.includes(entry[0]))),
          ...(artwork.categoryId ? { categoryId: artwork.categoryId } : {}) })
        : await adminRequest(path, method, multipart ? data : json, key);
      let savedProductId = productId;
      if (path === 'products' && result && typeof result === 'object' && 'product' in result) {
        const created = result.product as { _id?: unknown };
        if (typeof created._id === 'string') savedProductId = created._id;
      }
      if (terms && savedProductId && pricing.trade.dirty) {
        const requested = { ...terms, productId: savedProductId };
        try { pricing.saved((await wholesaleRequest<TradeTerms>('admin/terms', requested)).data); }
        catch {
          setPartialSave({ terms: requested, created: path === 'products' });
          setError('Product details saved. Wholesale pricing was not confirmed. Retry only wholesale pricing below; product and stock changes will not be repeated.');
          return;
        }
      }
      setStockChanged(false);
      if (productEditor) {
        if (!savedProductId) throw new Error('Product saved, but its identifier was not returned. Reload Products to continue.');
        // Photos go up before the product is published, so it never appears in the shop without them.
        if (photoFiles.length || (keepPhotos && path !== 'products')) {
          try {
            await uploadWithReceipt(savedProductId, photoFiles, path === 'products' ? 0 : mediaRevision, seconds => toast.message(`Pausing ${seconds} seconds, then uploading.`), path === 'products' ? undefined : keepPhotos ?? undefined);
            setPhotoFiles([]); setKeepPhotos(null);
          } catch (failure) {
            const reason = failure instanceof Error ? failure.message : 'upload failed.';
            if (path !== 'products') {
              // Stay on this product with the photos still chosen. Refresh issues a new save receipt for the retry.
              router.refresh();
              setError(`Details saved. The photos were not added, so nothing else changed: ${reason} Select Save again.`);
              return;
            }
            toast.error(`Product saved, but photos were not added: ${reason} Add them on the product page.`);
          }
        }
        // A choice is sent even when it matches what this page loaded: the product may have changed since, and a repeat does nothing.
        const chosen = publishChoice !== null || Boolean(downgraded) || publish !== liveAtLoad;
        if (chosen) await setProductLive(savedProductId, publish);
        // Not switched here: the answer says how the product stands now, which another person may have changed meanwhile.
        const stands = !chosen && path !== 'products' && result && typeof result === 'object' && 'disabled' in result && typeof result.disabled === 'boolean' ? !result.disabled : publish;
        toast.success(downgraded || (stands !== publish ? `Saved. Someone else ${stands ? 'published' : 'hid'} this product meanwhile; that was not changed.` : publish ? 'Saved and live' : 'Saved as draft'));
        if (mode === 'next' && productId) await openNext(productId);
        else if (mode === 'another') router.push(adminHref('/admin/products/new'));
        else if (path === 'products') router.push(adminHref(`/admin/products/${savedProductId}`));
        // The fields are rebuilt together with the saved record. Rebuilt any sooner they take the values from before this
        // save, and saving again would put those back.
        else startRefresh(() => { setPublished(null); router.refresh(); setVersion(value => value + 1); setStockChanged(false); });
        return;
      }
      setMessage(
        result && typeof result === "object" && "count" in result
          ? `Saved ${String(result.count)} products.`
          : isWhatsapp ? 'Accepted by provider. Delivery requires a delivery report.' : "Saved successfully.",
      );
      if (method === "POST") {
        form.reset();
        setVersion((value) => value + 1);
      }
      router.refresh();
    } catch (error) {
      setError(['whatsapp/text', 'whatsapp/s'].includes(path) ? 'Send failed or uncertain. Review delivery reports; identical input in this tab reuses the recovery receipt.' : error instanceof Error ? error.message : "Request failed.");
    } finally {
      setPending(false);
    }
  }
  const saveControls = (
      // Only the long product editor keeps its actions in view; a short form in a card places them after its fields.
      <div className={productEditor ? "sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface p-4 border border-line shadow-pop md:bottom-3" : "flex flex-wrap items-center justify-end gap-3"}>
        <div className={`min-w-0 text-[13px] max-sm:[&>p:not([role=alert])]:hidden ${error ? 'basis-full' : 'flex-1'}`}>
          {error ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad">{error}</p> : null}
          {!error && !message && footerNote ? <p className="m-0 text-xs text-mute">{footerNote}</p> : null}
          {!error && !message && productEditor ? <p className="m-0 text-xs text-mute">{published ? 'Saving publishes this product to the storefront.' : 'Saving keeps this product hidden from customers.'}</p> : null}
        </div>
        {productEditor ? <SwitchRow className="border-0 px-0 py-0 max-sm:[&_span_span]:hidden sm:w-auto sm:min-w-56" checked={published} disabled={pending} onCheckedChange={setPublished} title={published ? 'Published' : 'Draft'} hint={published ? 'Visible in the storefront' : 'Hidden from customers'} /> : null}
        {wasHidden && published ? <label className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={keepPublishing} disabled={pending} onChange={event => rememberPublishing(event.target.checked)} />Publish the next hidden ones too</label> : null}
        {partialSave ? <button className={buttonVariants({ variant: "default" })} type="button" disabled={pending} onClick={async () => {
          setPending(true);
          try {
            // A lost response may have committed. Read back before replaying a revision-sensitive write.
            const current = (await wholesaleRequest<TradeTerms>('admin/terms?' + new URLSearchParams({ productId: partialSave.terms.productId }))).data;
            const same = current.enabled === partialSave.terms.enabled && JSON.stringify(current.prices) === JSON.stringify(partialSave.terms.prices);
            if (!same && current.revision !== partialSave.terms.revision) throw Error('Wholesale pricing changed elsewhere. Open the product again to review the current rates.');
            pricing.saved(same ? current : (await wholesaleRequest<TradeTerms>('admin/terms', partialSave.terms)).data);
            setPartialSave(null); setError(''); setMessage('Product and channel prices saved.');
            if (publishChoice !== null || published !== liveAtLoad) await setProductLive(partialSave.terms.productId, published);
            router.push(adminHref(`/admin/products?saved=${published ? 'published' : 'draft'}`));
            router.refresh();
          } catch (failure) { setError(failure instanceof Error ? failure.message : 'Wholesale pricing could not be saved.'); }
          finally { setPending(false); }
        }}>{pending ? 'Retrying…' : 'Retry wholesale pricing'}</button> : <>
          {productId ? <button type="submit" data-mode="next" aria-keyshortcuts="Control+Enter Meta+Enter" className={buttonVariants({ variant: "outline" })} disabled={pending || !pricing.trade.ready}>{published && !liveAtLoad ? 'Publish & next' : 'Save & next'}</button> : null}
          {productEditor && path === 'products' ? <button type="submit" data-mode="another" className={buttonVariants({ variant: "outline" })} disabled={pending || !pricing.trade.ready}>Save & add another</button> : null}
          <button type="submit" data-mode="save" className={buttonVariants({ variant: "default" })} disabled={pending || (productEditor && !pricing.trade.ready)}>{pending ? "Saving…" : productEditor ? (published ? 'Save & publish' : 'Save draft') : label}</button>
        </>}
        {partialSave ? <Link href={`/admin/products/${partialSave.terms.productId}`}>Open saved product</Link> : null}
      </div>
  );
  const ordinarySections = sections.map((section, index) => <section className={`grid gap-4 ${index ? 'border-t border-line pt-4' : ''}`} key={`${section.title}-${index}`}>
    {!singleOpenSection ? <div className="[&_h2]:m-0 [&_h2]:text-base [&_h2]:font-semibold [&_p]:m-0 [&_p]:mt-0.5 [&_p]:text-[13px] [&_p]:text-mute"><div><h2>{section.title || 'Details'}</h2>{section.description ? <p>{section.description}</p> : null}</div></div> : null}
    <div className="grid gap-4 sm:grid-cols-2">{section.fields.map(renderField)}</div>
  </section>);
  const named = (name: string) => fields.filter(field => field.section === name && resolveKind(field) !== 'hidden');
  const grid = (list: Field[]) => <div className="grid gap-4 sm:grid-cols-2">{list.map(field => field.name === 'stockReason'
    ? <div key={field.name} hidden={!stockChanged} className="sm:col-span-2">{renderField({ ...field, required: stockChanged })}</div>
    : renderField(field))}</div>;
  const card = (title: string, description: string, body: ReactNode) => <section className="grid content-start gap-4 rounded-xl border border-line bg-surface p-5 md:p-6">
    <div className="[&_h2]:m-0 [&_h2]:text-base [&_h2]:font-semibold [&_p]:m-0 [&_p]:mt-0.5 [&_p]:text-[13px] [&_p]:text-mute"><h2>{title}</h2>{description ? <p>{description}</p> : null}</div>{body}
  </section>;
  const stockFieldNames = ['stock', 'stockReason'];
  const priceAndStock = (body: ReactNode) => productVat ? <ProductVatProvider {...productVat}>{body}</ProductVatProvider> : body;
  const moreGroups = ['Care & usage', 'Identifiers', 'Variants', 'Catalogue feeds'].filter(name => named(name).length);
  const productBody = <>
    {card('Basics', '', grid(named('Basics')))}
    {card('Price & stock', '', priceAndStock(<>
      {/* VAT and stock are shared by every channel, so only the retail price and offer follow the Retail switch. */}
      <VatSwitch />
      <fieldset disabled={!pricing.trade.retail} hidden={!pricing.trade.retail} className="m-0 min-w-0 border-0 p-0">{grid(named('Pricing').filter(field => !stockFieldNames.includes(field.name)))}</fieldset>
      {!pricing.trade.retail ? <p className="m-0 text-[13px] text-mute">Retail is off for this product. Turn it on under More details to set a retail price.</p> : null}
      {grid(named('Pricing').filter(field => stockFieldNames.includes(field.name)))}
    </>))}
    {card('Listing', 'Optional. A pack size and description help customers choose.', grid(named('Listing')))}
    <details className="group rounded-xl border border-line bg-surface" onInvalidCapture={event => { (event.target as HTMLElement).closest('details')?.setAttribute('open', ''); }}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        More details <span className="text-xs font-normal text-mute">Channels, care, identifiers, variants, feeds</span>
      </summary>
      <div className="grid gap-6 border-t border-line p-5 md:p-6">
        <div className="grid gap-3">
          <h3 className="m-0 text-sm font-semibold">Sales channels</h3>
          <ProductChannels trade={pricing.trade} onChange={pricing.setTrade} reload={pricing.reload} />
          <WholesalePrices trade={pricing.trade} onChange={pricing.setTrade} />
          {productAudience ? <div hidden={!pricing.trade.wholesale} className="grid gap-3"><ProductAudienceFields initial={productAudience} types={pricing.trade.types} /></div> : null}
        </div>
        {moreGroups.map(name => <div key={name} className="grid gap-3"><h3 className="m-0 text-sm font-semibold">{name}</h3>{grid(named(name))}</div>)}
        {productChecks}
      </div>
    </details>
  </>;
  /** "Delete" archives: the product leaves the shop and the catalogue, while its orders, history and photos are kept. */
  async function deleteProduct() {
    if (!productId) return;
    if (!(await ask('Delete this product? It disappears from the shop and the product list straight away. Past orders keep their own copy of the product, so order history is not affected.', { action: 'Delete product', danger: true }))) return;
    setDeleting(true);
    try { await adminRequest(`products/${productId}`, 'DELETE'); toast.success('Product deleted'); router.push(adminHref('/admin/products')); router.refresh(); }
    catch (failure) { toast.error(failure instanceof Error ? failure.message : 'The product could not be deleted.'); setDeleting(false); }
  }
  return <PendingPhotosContext.Provider value={{ files: photoFiles, setFiles: setPhotoFiles, keep: keepPhotos, setKeep: setKeepPhotos }}><div className="grid gap-4">{dialog}
    <div className={productEditor && productMedia ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]' : ''}>
    <div className="grid min-w-0 gap-4">
    <form ref={formRef} className="grid min-w-0 gap-4" onSubmit={submit} aria-busy={pending} onChange={event => {
      if (productEditor && event.target instanceof HTMLInputElement && event.target.name === 'stock') setStockChanged(event.target.value !== fields.find(field => field.name === 'expectedStock')?.value);
    }}>
      {fields.map(field => resolveKind(field) === 'hidden' ? renderField(field) : null)}
      <fieldset className="m-0 min-w-0 border-0 p-0" disabled={pending || Boolean(partialSave)}>
      <div key={version} className="grid gap-4">
      {productEditor ? productBody : ordinarySections}
      </div>
      </fieldset>
      {saveControls}
    </form>
    {productId ? <section className="grid gap-2 rounded-xl border border-line bg-surface p-5" aria-labelledby="delete-product-title"><h2 id="delete-product-title" className="m-0 text-base font-semibold">Delete product</h2><p className="m-0 text-[13px] text-mute">Removes it from the shop and the list. Past orders keep their own record of it.</p><div><Button variant="outline" disabled={pending || deleting} onClick={() => void deleteProduct()} className="border-bad text-bad hover:bg-bad-soft">{deleting ? 'Deleting…' : 'Delete product'}</Button></div></section> : null}
    </div>
    {productEditor && productMedia ? <div className="min-w-0 max-xl:order-first xl:sticky xl:top-20">{productMedia}</div> : null}
    </div>
  </div></PendingPhotosContext.Provider>;
}

export { NotificationSettings } from './notification-settings';
export function BulkTemplates({
  recipients,
}: {
  recipients: { from: string; name: string; promotionStatus: string }[];
}) {
  const { ask, dialog } = useConfirm();
  const [selected, setSelected] = useState<string[]>([]);
  const [csvNumbers, setCsvNumbers] = useState<string[]>([]);
  const [csvError, setCsvError] = useState("");
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(await ask(`Send this approved template to ${selected.length} selected recipients?`, { action: 'Send template' }))) return;
    const data = new FormData(form);
    setPending(true);
    setResults([]);
    for (const recipient of selected) {
      try {
        const payload = {
          recipient,
          template: data.get("template"),
          link: data.get("link"),
        };
        await adminRequest("whatsapp/s", "POST", payload, await whatsappRetryKey('whatsapp/s', payload));
        setResults((previous) => [
          ...previous,
          `${recipient}: accepted by provider`,
        ]);
      } catch {
        setResults((previous) => [
          ...previous,
          `${recipient}: failed or uncertain; check delivery reports before retrying`,
        ]);
      }
    }
    setPending(false);
  }
  return (
    <form className="mb-4 grid gap-4 rounded-xl bg-surface p-5 border border-line md:p-6" onSubmit={send}>
      {dialog}
      <div className="mb-1 [&_h2]:m-0 [&_h2]:text-base [&_h2]:font-semibold">
        <div>
          <h2>Broadcast template</h2>
          <p className="m-0 text-[13px] text-mute">Send one approved template to a reviewed recipient list. Delivery requires a provider report.</p>
        </div>
      </div>
      <div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-lg border-2 border-dashed border-line-strong bg-soft p-4 hover:bg-fill sm:col-span-2" htmlFor="recipient-csv">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-fill [&>svg]:size-5" aria-hidden="true">
              <CloudArrowUpIcon />
            </span>
            <span className="grid min-w-0 text-[13px] [&>strong]:font-semibold [&>span]:text-xs [&>span]:text-mute">
              <strong>Recipient CSV</strong>
              <span>First column · up to 25 numbers · 256 KB</span>
            </span>
            <input
              id="recipient-csv"
              type="file" className="ml-auto min-w-0 max-w-[45%] text-xs text-mute"
              accept=".csv,text/csv"
              disabled={pending}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 256000) {
                  setCsvError("CSV must be smaller than 256 KB.");
                  return;
                }
                const numbers = [
                  ...new Set(
                    (await file.text())
                      .split(/\r?\n/)
                      .filter((line) => line.trim())
                      .map((line) =>
                        line.split(",")[0]!.trim().replace(/^"|"$/g, ""),
                      ),
                  ),
                ];
                if (
                  numbers.length > 25 ||
                  numbers.some((value) => !/^\+?[0-9]{1,20}$/.test(value))
                ) {
                  setCsvError(
                    "Use up to 25 recipient numbers in the first column, without a header.",
                  );
                  return;
                }
                setCsvNumbers(numbers);
                setSelected(numbers);
                setCsvError("");
              }}
            />
          </label>
          {csvError ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad">{csvError}</p> : null}
          {csvNumbers.length ? (
            <p className="m-0 text-[13px] text-mute">
              Imported {csvNumbers.length} recipient numbers. Review the CSV and
              promotion permissions before sending.
            </p>
          ) : null}
        </div>
      </div>
      <fieldset className="m-0 border-0 p-0" disabled={pending}>
        <legend className="mb-1.5 text-[13px] font-medium">Recipients</legend>
        <div className="grid max-h-80 gap-1 overflow-y-auto rounded-lg bg-soft p-2 [&_label]:flex [&_label]:items-center [&_label]:gap-3 [&_label]:rounded-lg [&_label]:p-2.5 [&_label]:text-[13px]">
          {recipients.map((item) => {
            const eligible =
              item.promotionStatus !== "Stop promotions" &&
              item.promotionStatus !== "false";
            return (
              <label key={item.from}>
                <input
                  type="checkbox"
                  disabled={!eligible}
                  checked={selected.includes(item.from)}
                  onChange={(event) =>
                    setSelected((previous) =>
                      event.target.checked
                        ? [...previous, item.from]
                        : previous.filter((value) => value !== item.from),
                    )
                  }
                />
                {item.name} ({item.from})
                {!eligible ? " · Promotions disabled" : ""}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="grid gap-1.5 text-[13px] font-medium" htmlFor="bulk-template">
          Template name
          <input className={inputClass} id="bulk-template" name="template" required />
        </label>
        <label className="grid gap-1.5 text-[13px] font-medium" htmlFor="bulk-link">
          Image URL
          <input className={inputClass} id="bulk-link" name="link" type="url" required />
        </label>
        <button className={buttonVariants({ variant: "default" })} disabled={pending || !selected.length}>
          {pending ? "Sending…" : `Send to ${selected.length} recipients`}
        </button>
      </div>
      <div role="status">
        {results.map((value) => (
          <p key={value}>{value}</p>
        ))}
      </div>
    </form>
  );
}
