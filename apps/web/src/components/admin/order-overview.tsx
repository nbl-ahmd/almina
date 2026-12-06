import { Badge } from './ui';
import { cn } from './cn';

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => value && typeof value === 'object' && !Array.isArray(value) ? value as Rec : {};
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const aed = (minor: number) => `AED ${(minor / 100).toFixed(2)}`;
const steps = [['pending', 'Received'], ['confirmed', 'Confirmed'], ['packed', 'Packed'], ['dispatched', 'Dispatched']] as const;
const link = 'inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink no-underline hover:border-ink-2';

/** Why the customer paid this delivery fee, from the totals stored with the order. Older orders say only what was charged. */
export function deliveryExplanation(order: Rec): { amount: string; why: string } | null {
  const totals = rec(order.totals), fee = typeof totals.deliveryFeeMinor === 'number' ? totals.deliveryFeeMinor : null;
  if (fee === null) return null;
  const waiver = rec(totals.deliveryWaiver), rate = rec(totals.deliveryRate), area = text(rec(order.routing).areaLabel);
  if (waiver.rule === 'radius') return { amount: aed(0), why: `Free delivery range${typeof waiver.distanceM === 'number' ? ` · ${(waiver.distanceM / 1000).toFixed(1)} km from the centre point` : ''}` };
  if (fee === 0) return { amount: aed(0), why: 'Free delivery (order value reached the free-delivery amount)' };
  if (rate.source === 'area') return { amount: aed(fee), why: `Place rate${area ? ` for ${area}` : ''}` };
  return { amount: aed(fee), why: `${text(rec(order.customer).emirate) || 'Emirate'} delivery fee` };
}

/** The first thing staff need: where the order is in the flow, who it is for, how to reach them and what delivery cost. */
export function OrderOverview({ order }: { order: Rec }) {
  const customer = rec(order.customer), status = text(order.status), index = steps.findIndex(([id]) => id === status);
  const closed = status === 'cancelled' || status === 'refunded';
  const phone = text(customer.mobile).replace(/[^\d+]/g, ''), whatsapp = phone.replace(/^\+/, '').replace(/^00/, '').replace(/^0/, '971');
  const map = text(customer.maplink), delivery = deliveryExplanation(order), area = text(rec(order.routing).areaLabel);
  return <section aria-label="Order summary" className="mb-4 grid gap-4 rounded-xl border border-line bg-surface p-5">
    {closed ? <p role="status" className="m-0 rounded-lg bg-fill px-4 py-3 text-sm font-medium">This order is {status}. No further fulfilment steps are available.</p>
      : <ol className="m-0 grid list-none grid-cols-4 gap-2 p-0" aria-label="Fulfilment progress">{steps.map(([id, label], position) => <li key={id} aria-current={position === index ? 'step' : undefined}
        className={cn('grid gap-1 border-t-4 pt-2 text-[13px]', position <= index ? 'border-ink font-semibold text-ink' : 'border-line text-mute')}>
        <span>{label}</span><span className="text-[11px] font-normal">{position < index ? 'Done' : position === index ? 'Now' : 'Next'}</span></li>)}</ol>}
    <div className="grid gap-4 md:grid-cols-3">
      <div className="min-w-0"><p className="m-0 text-xs text-mute">Customer</p><p className="m-0 mt-0.5 break-words text-sm font-semibold">{text(customer.name) || '—'}</p>
        <p className="m-0 mt-0.5 text-[13px] text-ink-2">{[text(customer.buildingname), text(customer.flatno)].filter(Boolean).join(', ')}{text(customer.address) ? `${text(customer.buildingname) || text(customer.flatno) ? ' · ' : ''}${text(customer.address)}` : ''}</p>
        <p className="m-0 mt-0.5 text-[13px] text-ink-2">{[text(customer.city), text(customer.emirate)].filter(Boolean).join(', ')}{area && area !== text(customer.city) ? <> · <Badge tone={area === 'Unrecognized delivery area' ? 'warning' : 'neutral'}>{area}</Badge></> : null}</p>
        {text(customer.note) ? <p className="m-0 mt-1 rounded-md bg-soft px-2 py-1 text-[13px]"><strong>Note:</strong> {text(customer.note)}</p> : null}</div>
      <div className="min-w-0"><p className="m-0 text-xs text-mute">Contact</p>
        <div className="mt-1 flex flex-wrap gap-2">{phone.length >= 7 ? <a className={link} href={`tel:${phone}`}>Call {text(customer.mobile)}</a> : null}{whatsapp.length >= 9 ? <a className={link} href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">WhatsApp</a> : null}{/^https:\/\//.test(map) ? <a className={link} href={map} target="_blank" rel="noreferrer">Open map</a> : null}</div></div>
      <div className="min-w-0"><p className="m-0 text-xs text-mute">Delivery fee</p>
        {delivery ? <><p className="m-0 mt-0.5 text-sm font-semibold tabular-nums">{delivery.amount}</p><p className="m-0 mt-0.5 text-[13px] text-ink-2">{delivery.why}</p></> : <p className="m-0 mt-0.5 text-sm">{typeof customer.deliveryFee === 'number' ? `AED ${customer.deliveryFee.toFixed(2)}` : '—'}</p>}</div>
    </div>
  </section>;
}
