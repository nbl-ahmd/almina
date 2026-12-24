'use client';
import { useId, useState } from 'react';
import Image from 'next/image';
import { inputClass } from './shadcn/styles';
import { uploadArtwork } from '../../lib/admin/artwork-upload';
import { artworkShapeWarning, type ArtworkSize } from '../../lib/storefront/artwork';

/** One image field for storefront artwork (campaigns, sections, brand logos): upload a file or paste an approved URL.
 *  Uploads go from the browser straight to the configured Cloudinary account; the server only signs and verifies them.
 *  Images are shrunk to fit 2000 × 2000 and saved as WebP; proportions and transparency are kept, nothing is cropped. */
export function ImageUploadField({ label, value, onChange, hint, size, frame, disabled = false }: {
  label: string; value: string; onChange: (url: string) => void; hint?: string | undefined; size?: string | undefined; disabled?: boolean;
  /** The fixed storefront frame this image fills; a differently shaped image gets a warning. */
  frame?: ArtworkSize | undefined;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // Remembered with its address, so a replaced image never shows the previous file's warning.
  const [natural, setNatural] = useState<(ArtworkSize & { src: string }) | null>(null);
  const shape = frame && natural?.src === value ? artworkShapeWarning(natural, frame) : null;
  // The pasted address is previewed only once it is a whole one: half-typed text is not an image.
  const previewable = /^(https:\/\/[^/\s]+\/\S+|\/(?!\/)\S+)$/.test(value);
  async function upload(file: File) {
    setBusy(true); setError('');
    try {
      onChange((await uploadArtwork('marketing', [file])).image);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Upload failed.'); }
    finally { setBusy(false); }
  }
  return <div className="grid gap-1.5 text-sm font-medium">
    <label htmlFor={id + '-url'}>{label}{size ? <span className="ms-1 font-normal text-mute">({size})</span> : null}</label>
    <div className="flex flex-wrap items-center gap-3">
      {previewable ? <span className="relative block h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-line bg-soft"><Image src={value} alt="" fill sizes="112px" className="object-contain" unoptimized onLoad={event => setNatural({ src: value, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} /></span> : null}
      <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium transition-colors duration-150 hover:bg-fill has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink">
        {busy ? 'Uploading…' : value ? 'Replace image' : 'Upload image'}
        <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/avif" disabled={disabled || busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} />
      </label>
      {value ? <button type="button" className="min-h-11 text-sm font-medium underline" disabled={disabled || busy} onClick={() => onChange('')}>Remove</button> : null}
    </div>
    <input id={id + '-url'} aria-label={`${label} URL`} className={inputClass} type="url" value={value} disabled={disabled || busy} placeholder="or paste an approved https:// image URL" onChange={event => onChange(event.target.value.trim())} />
    {hint ? <span className="text-xs font-normal text-mute">{hint}</span> : null}
    {shape ? <span role="status" className="rounded-lg bg-warn-soft p-2 text-xs font-normal text-warn">{shape}</span> : null}
    {error ? <span role="alert" className="text-xs font-normal text-danger">{error}</span> : null}
  </div>;
}
