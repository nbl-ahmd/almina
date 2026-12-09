'use client';

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BoldIcon, H2Icon, ListBulletIcon, NumberedListIcon } from '@heroicons/react/24/outline';
import { RichText } from '../rich-text';
import { cn } from './cn';
import { focusRing, textareaClass } from './shadcn/styles';
import { toggleBold, toggleLines } from '../../lib/admin/rich-text-edit';

const tools = [
  { id: 'bold', label: 'Bold (Ctrl+B)', Icon: BoldIcon },
  { id: 'heading', label: 'Heading', Icon: H2Icon },
  { id: 'bullet', label: 'Bulleted list', Icon: ListBulletIcon },
  { id: 'number', label: 'Numbered list', Icon: NumberedListIcon },
] as const;

/** A textarea with formatting buttons and a preview. The value stays plain text, written with a few Markdown marks, so the
 *  field still submits as an ordinary form value and older descriptions open unchanged. */
export function RichTextField({ id, name, value: initial, max, rows = 5, required, label, describedBy, placeholder }: {
  id: string; name: string; value?: string | undefined; max: number; rows?: number; required?: boolean | undefined;
  label: string; describedBy?: string | undefined; placeholder?: string | undefined;
}) {
  const [value, setValue] = useState(initial ?? '');
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const area = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    if (!selection.current || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(...selection.current);
    selection.current = null;
  }, [value]);

  function apply(tool: typeof tools[number]['id']) {
    const element = area.current;
    if (!element) return;
    const { selectionStart: start, selectionEnd: end } = element;
    const edit = tool === 'bold' ? toggleBold(value, start, end) : toggleLines(value, start, end, tool);
    if (edit.value.length > max) return;
    selection.current = [edit.start, edit.end];
    setValue(edit.value);
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') { event.preventDefault(); apply('bold'); }
  };
  const tab = (active: boolean) => cn('h-7 rounded-md px-2.5 text-[13px] font-medium', focusRing, active ? 'bg-ink text-white' : 'text-ink-2 hover:bg-fill');

  return <div className="grid gap-1.5">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-fill/60 p-1">
      <div className="flex items-center gap-0.5" role="toolbar" aria-label={`${label} formatting`} aria-controls={id}>
        {tools.map(({ id: tool, label: title, Icon }) => <button key={tool} type="button" title={title} aria-label={title}
          disabled={mode === 'preview'} onClick={() => apply(tool)}
          className={cn('grid size-8 place-items-center rounded-md text-ink-2 hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent', focusRing)}>
          <Icon className="size-4" aria-hidden="true" />
        </button>)}
      </div>
      <div className="flex items-center gap-0.5" role="group" aria-label={`${label} view`}>
        <button type="button" aria-pressed={mode === 'write'} className={tab(mode === 'write')} onClick={() => setMode('write')}>Write</button>
        <button type="button" aria-pressed={mode === 'preview'} className={tab(mode === 'preview')} onClick={() => setMode('preview')}>Preview</button>
      </div>
    </div>
    {/* Kept in the form while the preview shows, so the saved value never depends on which view is open. */}
    <textarea ref={area} id={id} name={name} className={cn(textareaClass, mode === 'preview' && 'hidden')} rows={rows} maxLength={max}
      required={required} aria-label={label} aria-describedby={describedBy} placeholder={placeholder} value={value}
      onChange={event => setValue(event.target.value)} onKeyDown={onKeyDown} />
    {mode === 'preview' ? <div className="min-h-24 rounded-lg border border-line bg-surface px-3 py-2" aria-live="polite">
      {value.trim() ? <RichText text={value} className="space-y-3 text-sm leading-6 wrap-anywhere" /> : <p className="m-0 text-[13px] text-mute">Nothing to preview yet.</p>}
    </div> : null}
    <p className="m-0 flex justify-between gap-3 text-xs text-mute">
      <span>Select text, then use the buttons. Blank line starts a new paragraph.</span>
      <span className="tabular-nums" aria-hidden="true">{value.length.toLocaleString('en')} / {max.toLocaleString('en')}</span>
    </p>
  </div>;
}
