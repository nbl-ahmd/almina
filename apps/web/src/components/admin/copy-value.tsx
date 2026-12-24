'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { ClipboardDocumentIcon, CheckIcon } from '@heroicons/react/24/outline';

/** A labelled identifier staff compare against the pack or search by: plain selectable text, with a one-tap copy. */
export function CopyValue({ label, value, empty = 'Not set' }: { label: string; value: string; empty?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); toast.success(`${label} copied`); setTimeout(() => setCopied(false), 2000); }
    catch { toast.error('Copying is not allowed here. Select the number and copy it.'); }
  }
  return <span className="inline-flex flex-wrap items-center gap-2 text-sm">
    <span className="text-mute">{label}</span>
    <strong data-copy-value className="select-all rounded-md bg-fill px-2 py-0.5 font-mono text-[15px] font-semibold tracking-wide text-ink">{value || empty}</strong>
    {value ? <button type="button" onClick={() => void copy()} aria-label={`Copy ${label.toLowerCase()}`}
      className="inline-flex h-7 max-md:min-h-11 items-center gap-1 rounded-md border border-line-strong bg-surface px-2 text-xs font-medium text-ink outline-0 hover:bg-fill focus-visible:outline-2 focus-visible:outline-ink">
      {copied ? <CheckIcon className="size-3.5" aria-hidden="true" /> : <ClipboardDocumentIcon className="size-3.5" aria-hidden="true" />}{copied ? 'Copied' : 'Copy'}
    </button> : null}
  </span>;
}
