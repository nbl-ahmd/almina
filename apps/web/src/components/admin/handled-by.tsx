'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { adminRequest } from './controls';
import { buttonVariants } from './ui';
import { CategoryDialog, DialogActions, TextField } from './category-dialog';

/** Same rule as the server: a name, 2 to 60 characters. */
export const validHandledBy = (value: string) => /^[\p{L}][\p{L}\p{M} .'’-]{1,59}$/u.test(value.trim());
export const handledByHint = 'Who is doing this. Several people share the store login, so type your own name. It is kept with the order.';

export function HandledByField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <TextField label="Your name" value={value} onChange={onChange} hint={handledByHint} />;
}

/** One step of the order (confirm, pack): asks who is doing it, then records it. */
export function OrderStep({ path, title, description, children }: { path: string; title: string; description: string; children: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!pending) { setOpen(false); setError(''); } };
  return <span>
    <button type="button" className={buttonVariants({ variant: 'primary', size: 'sm' })} onClick={() => setOpen(true)}>{children}</button>
    <CategoryDialog title={title} description={description} open={open} onClose={close}>
      <form className="grid gap-4" onSubmit={async event => {
        event.preventDefault();
        if (!validHandledBy(by)) { setError('Type your name (letters only, at least 2).'); return; }
        setPending(true); setError('');
        try { await adminRequest(path, 'POST', { handledBy: by.trim() }); toast.success('Done'); setOpen(false); router.refresh(); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed.'); }
        finally { setPending(false); }
      }}>
        <HandledByField value={by} onChange={setBy} />
        <DialogActions pending={pending} error={error} submit={children} onCancel={close} />
      </form>
    </CategoryDialog>
  </span>;
}
