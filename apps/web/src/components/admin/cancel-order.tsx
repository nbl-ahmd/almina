'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { adminRequest } from './controls';
import { buttonVariants } from './ui';
import { CategoryDialog, DialogActions, SelectField, TextField } from './category-dialog';

/** What the customer is told. The values are the API's cancel reasons; the wording they see is written in the e-mail. */
const reasons = [
  { value: 'out_of_stock', label: 'Items are out of stock' },
  { value: 'unreachable', label: 'Could not reach the customer' },
  { value: 'customer_request', label: 'The customer asked to cancel' },
  { value: 'unable_to_deliver', label: 'Cannot deliver to this address' },
  { value: 'other', label: 'Another reason' },
];

/** Cancels an order after asking why, then e-mails the customer. The server stores the reason on the order. */
export function CancelOrder({ id, warning }: { id: string; warning: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!pending) { setOpen(false); setError(''); } };
  return <span>
    <button type="button" className={`${buttonVariants({ variant: 'danger', size: 'sm' })} text-bad`} onClick={() => setOpen(true)}>Cancel order</button>
    <CategoryDialog title="Cancel this order?" description={warning} open={open} onClose={close}>
      <form className="grid gap-4" onSubmit={async event => {
        event.preventDefault();
        if (!reason) { setError('Choose why the order is being cancelled. The customer is told.'); return; }
        setPending(true); setError('');
        try {
          await adminRequest(`orders/cancel/${id}`, 'PUT', { cancelled: true, cancelReason: reason, ...(note.trim() ? { cancelNote: note.trim() } : {}) });
          toast.success('Order cancelled. The customer has been emailed.');
          setOpen(false); router.refresh();
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'The order could not be cancelled.'); }
        finally { setPending(false); }
      }}>
        <SelectField label="Why is it being cancelled?" value={reason} onChange={setReason}
          options={[{ value: '', label: 'Choose a reason' }, ...reasons]} hint="The customer receives an email with this reason." />
        <TextField label="Message to the customer (optional)" value={note} onChange={setNote} hint="Shown in the email. Up to 80 characters." />
        <DialogActions pending={pending} error={error} submit="Cancel order" onCancel={close} />
      </form>
    </CategoryDialog>
  </span>;
}
