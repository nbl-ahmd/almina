"use client";
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { HandledByField, validHandledBy } from './handled-by';
import { adjustQuote, type OrderFulfilment } from '@almina/contracts/order-adjustment';
import { reductionConfirmation } from '../../lib/admin/supply-copy';
import { useConfirm } from './confirm-dialog';
import { adminRequest } from './controls';
import { buttonVariants, selectClass, textareaClass } from './shadcn/styles';

const aed = (minor: number) => `AED ${(minor / 100).toFixed(2)}`;
const refundText = {
  on_dispatch: 'will be refunded to the card when you dispatch the order.',
  requested: 'refund has been requested from Stripe.',
  sent: 'has been refunded to the card.',
  attention: 'could not be refunded automatically. Check this payment in Stripe.',
} as const;

/** Supplying less than ordered: what was changed so far, and the form to lower quantities before dispatch. */
export function OrderSupply({ orderId, fulfilment, online }: { orderId: string; fulfilment: OrderFulfilment; online: boolean }) {
  const { ordered, supplied, revision, adjustable, refund } = fulfilment;
  const router = useRouter();
  const now = new Map(supplied.lines.map(line => [line.productId, line.quantity]));
  const [open, setOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [by, setBy] = useState('');
  const [pending, setPending] = useState(false);
  const { ask, dialog } = useConfirm();
  const chosen = new Map(ordered.lines.map(line => [line.productId, quantities[line.productId] ?? now.get(line.productId) ?? 0]));
  const changed = ordered.lines.filter(line => chosen.get(line.productId) !== (now.get(line.productId) ?? 0));
  const nothingLeft = ![...chosen.values()].some(quantity => quantity > 0);
  const preview = changed.length && !nothingLeft ? adjustQuote(ordered, chosen) : null;
  const short = ordered.lines.filter(line => (now.get(line.productId) ?? 0) < line.quantity);
  const name = (line: OrderFulfilment['ordered']['lines'][number]) => line.variantLabel ? `${line.name} (${line.variantLabel})` : line.name;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!preview) return;
    if (!validHandledBy(by)) { toast.error('Type your name first. It is kept with the order.'); return; }
    const { message, ...options } = reductionConfirmation({ card: online, totalMinor: preview.totalMinor, offMinor: ordered.totalMinor - preview.totalMinor,
      changes: changed.map(line => ({ name: name(line), from: now.get(line.productId) ?? 0, to: chosen.get(line.productId)! })) });
    if (!await ask(message, options)) return;
    setPending(true);
    try {
      await adminRequest(`orders/${orderId}/adjust`, 'POST', { revision, reason, customerAgreed: agreed, handledBy: by.trim(),
        items: changed.map(line => ({ productId: line.productId, quantity: chosen.get(line.productId)! })) });
      toast.success('Quantities updated. The customer is being emailed.');
      setOpen(false); setQuantities({}); setReason(''); setAgreed(false); setBy('');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Request failed.');
    } finally {
      setPending(false);
    }
  }

  if (!short.length && !adjustable) return null;
  return (
    <div className="mt-3 grid gap-3">
      {short.length ? <div className="grid gap-1 rounded-lg bg-warn-soft px-4 py-3 text-[13px] [&_p]:m-0">
        <p className="font-semibold">Supplying less than ordered</p>
        {short.map(line => <p key={line.productId}>{name(line)}: {now.get(line.productId) ?? 0} of {line.quantity}</p>)}
        <p>New total {aed(supplied.totalMinor)} (ordered {aed(ordered.totalMinor)}).</p>
        {refund ? <p className={refund.state === 'attention' ? 'font-semibold text-bad' : undefined}>{aed(refund.amountMinor)} {refundText[refund.state]}</p> : null}
        {!online ? <p>Collect {aed(supplied.totalMinor)} on delivery.</p> : null}
        {fulfilment.reason ? <p className="text-mute">Note: {fulfilment.reason}</p> : null}
      </div> : null}
      {adjustable && !open ? <button type="button" className={`${buttonVariants({ variant: 'outline', size: 'sm' })} justify-self-start`} onClick={() => setOpen(true)}>Some items unavailable?</button> : null}
      {adjustable && open ? <form className="grid gap-3 rounded-lg border border-line p-4 text-[13px] [&_p]:m-0" onSubmit={save}>
        <p>Call the customer first. Choose how many of each item you can send.</p>
        {ordered.lines.map(line => <label key={line.productId} className="flex items-center justify-between gap-3">
          <span className="min-w-0 flex-1 break-words">{name(line)}<span className="block text-xs text-mute">Ordered {line.quantity}</span></span>
          <span className="w-20 shrink-0"><select aria-label={`Quantity to send: ${name(line)}`} className={`${selectClass} w-full`} value={chosen.get(line.productId)}
            onChange={event => setQuantities(current => ({ ...current, [line.productId]: Number(event.target.value) }))}>
            {Array.from({ length: (now.get(line.productId) ?? 0) + 1 }, (_, quantity) => <option key={quantity} value={quantity}>{quantity}</option>)}
          </select></span>
        </label>)}
        {nothingLeft ? <p role="alert" className="text-bad">Nothing would be sent. Cancel the order instead.</p> : null}
        {preview ? <p className="rounded-lg bg-soft px-3 py-2 font-medium" role="status">New total {aed(preview.totalMinor)}. {online
          ? `${aed(ordered.totalMinor - preview.totalMinor)} will be refunded at dispatch.`
          : `Collect ${aed(preview.totalMinor)} on delivery.`}</p> : null}
        <label className="grid gap-1.5 font-medium">Why?
          <textarea className={textareaClass} rows={2} required minLength={3} maxLength={300} value={reason} onChange={event => setReason(event.target.value)} placeholder="For example: only one pack left on the shelf" />
        </label>
        <HandledByField value={by} onChange={setBy} />
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 size-4 shrink-0" required checked={agreed} onChange={event => setAgreed(event.target.checked)} />I called the customer and they agreed to this change.</label>
        <p className="text-xs text-mute">Online stock is not changed. Correct the product’s stock in Products if it is wrong.</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonVariants({ variant: 'primary', size: 'sm' })} disabled={pending || !preview}>{pending ? 'Saving…' : 'Review change'}</button>
          <button type="button" className={buttonVariants({ variant: 'outline', size: 'sm' })} disabled={pending} onClick={() => { setOpen(false); setQuantities({}); }}>Keep as ordered</button>
        </div>
      </form> : null}
      {dialog}
    </div>
  );
}
