'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { adminRequest } from './controls';
import { buttonVariants } from './ui';
import { CategoryDialog, DialogActions, SelectField, TextField } from './category-dialog';
import { HandledByField, validHandledBy } from './handled-by';

/** What the customer is told. The values are the API's cancel reasons; the wording they see is written in the e-mail. */
export const cancelReasons = [
  { value: 'out_of_stock', label: 'Items are out of stock' },
  { value: 'unreachable', label: 'Could not reach the customer' },
  { value: 'customer_request', label: 'The customer asked to cancel' },
  { value: 'unable_to_deliver', label: 'Cannot deliver to this address' },
  { value: 'other', label: 'Another reason' },
];
export const cancelReasonLabel = (value: unknown) => cancelReasons.find(reason => reason.value === value)?.label ?? 'No reason given';
export type CancellationRequest = { state?: string; handledBy?: string; reason?: string; note?: string };

/**
 * Cancelling is the one step that cannot be undone, so it is guarded. An administrator cancels (after typing the order number),
 * everyone else only sends a request that an administrator approves or declines. Either way the person is named and the reason is
 * required, because the customer is emailed it.
 */
export function CancelOrder({ id, orderNumber, admin, warning, request }: { id: string; orderNumber: string; admin: boolean; warning: string; request?: CancellationRequest | undefined }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(request?.reason ?? '');
  const [note, setNote] = useState(request?.note ?? '');
  const [by, setBy] = useState('');
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!pending) { setOpen(false); setError(''); } };
  const label = admin ? (request ? 'Approve cancellation' : 'Cancel order') : 'Request cancellation';
  return <span>
    <button type="button" className={`${buttonVariants({ variant: 'danger', size: 'sm' })} text-bad`} onClick={() => setOpen(true)}>{label}</button>
    <CategoryDialog title={admin ? 'Cancel this order?' : 'Ask an administrator to cancel this order?'}
      description={admin ? warning : 'The order is not cancelled yet. An administrator will approve or decline your request, and nothing else changes until they do.'} open={open} onClose={close}>
      <form className="grid gap-4" onSubmit={async event => {
        event.preventDefault();
        if (!reason) { setError('Choose why the order is being cancelled. The customer is told.'); return; }
        if (!validHandledBy(by)) { setError('Type your name (letters only, at least 2).'); return; }
        if (admin && typed.trim().toUpperCase() !== orderNumber.toUpperCase()) { setError(`Type ${orderNumber} to confirm.`); return; }
        setPending(true); setError('');
        try {
          await adminRequest(`orders/cancel/${id}`, 'PUT', { cancelled: true, cancelReason: reason, handledBy: by.trim(), ...(note.trim() ? { cancelNote: note.trim() } : {}) });
          toast.success(admin ? 'Order cancelled. The customer has been emailed.' : 'Request sent. An administrator has to approve it.');
          setOpen(false); router.refresh();
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'The order could not be cancelled.'); }
        finally { setPending(false); }
      }}>
        {request ? <p className="m-0 rounded-lg bg-fill px-3 py-2 text-[13px]">Requested by {request.handledBy ?? 'staff'}: {cancelReasonLabel(request.reason)}{request.note ? ` — ${request.note}` : ''}</p> : null}
        <SelectField label="Why is it being cancelled?" value={reason} onChange={setReason}
          options={[{ value: '', label: 'Choose a reason' }, ...cancelReasons]} hint="The customer receives an email with this reason." />
        <TextField label="Message to the customer (optional)" value={note} onChange={setNote} hint="Shown in the email. Up to 80 characters." />
        <HandledByField value={by} onChange={setBy} />
        {admin ? <TextField label={`Type ${orderNumber} to confirm`} value={typed} onChange={setTyped} hint="This cannot be undone. Stock is returned and a paid card order is refunded." /> : null}
        <DialogActions pending={pending} error={error} submit={admin ? 'Cancel order' : 'Send request'} onCancel={close} />
      </form>
    </CategoryDialog>
  </span>;
}

/** An administrator turns down a request. The order carries on as before. */
export function DeclineCancellation({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!pending) { setOpen(false); setError(''); } };
  return <span>
    <button type="button" className={buttonVariants({ variant: 'outline', size: 'sm' })} onClick={() => setOpen(true)}>Decline request</button>
    <CategoryDialog title="Decline this cancellation request?" description="The order stays as it is and staff can carry on with it." open={open} onClose={close}>
      <form className="grid gap-4" onSubmit={async event => {
        event.preventDefault();
        if (!validHandledBy(by)) { setError('Type your name (letters only, at least 2).'); return; }
        setPending(true); setError('');
        try { await adminRequest(`orders/decline-cancel/${id}`, 'PUT', { handledBy: by.trim() }); toast.success('Request declined.'); setOpen(false); router.refresh(); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed.'); }
        finally { setPending(false); }
      }}>
        <HandledByField value={by} onChange={setBy} />
        <DialogActions pending={pending} error={error} submit="Decline request" onCancel={close} />
      </form>
    </CategoryDialog>
  </span>;
}
