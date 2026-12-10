import Link, { AdminSearchForm } from './link';
import { inputClass, selectClass } from './shadcn/styles';
import { Badge, buttonVariants } from './ui';
import { cn } from './cn';

export type OrderCounts = { pending: number; confirmed: number; packed: number; dispatched: number; review: number };
type Branch = { id: string; name: string };
const queues = [
  { id: 'pending', label: 'To confirm', hint: 'New orders waiting for a decision', tone: 'warning' as const },
  { id: 'confirmed', label: 'To pack', hint: 'Confirmed, waiting to be packed', tone: 'info' as const },
  { id: 'packed', label: 'To dispatch', hint: 'Packed, waiting for the driver', tone: 'info' as const },
  { id: 'dispatched', label: 'Out for delivery', hint: 'On the way to the customer', tone: 'neutral' as const },
] as const;
const shown = (value: number | undefined) => value === undefined ? '' : value >= 1000 ? '999+' : String(value);

/**
 * The working view of the order queue: one tile per stage of the fulfilment flow with how many orders are waiting,
 * one search box (order number or customer mobile) and, for administrators, a branch filter. Everything is a plain
 * link or GET form, so it needs no client code and every view can be bookmarked or shared.
 */
export function OrdersToolbar({ active, review, q, branch, counts, branches }: { active: string; review: boolean; q: string; branch: string; counts: OrderCounts | null; branches: Branch[] | null }) {
  const keep = (extra: Record<string, string>) => { const next = new URLSearchParams(extra); if (q) next.set('q', q); if (branch) next.set('branch', branch); const text = next.toString(); return `/admin/orders${text ? `?${text}` : ''}`; };
  const clearHref = '/admin/orders' + (active !== 'all' || review ? '?' + new URLSearchParams({ ...(active !== 'all' ? { status: active } : {}), ...(review ? { review: '1' } : {}) }).toString() : '');
  return <div className="mb-4 grid gap-4">
    <nav aria-label="Order queues" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {queues.map(queue => {
        const count = counts?.[queue.id], isActive = active === queue.id && !review;
        return <Link key={queue.id} href={keep({ status: queue.id })} aria-current={isActive ? 'page' : undefined}
          className={cn('grid min-h-[84px] content-between gap-1 rounded-xl border p-3 no-underline transition-colors', isActive ? 'border-ink bg-surface' : 'border-line bg-surface hover:border-ink-2')}>
          <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-ink-2">{queue.label}{count ? <Badge tone={queue.tone}>{shown(count)}</Badge> : null}</span>
          <span className="text-[12px] text-mute">{count === 0 ? 'Nothing waiting' : queue.hint}</span>
        </Link>;
      })}
    </nav>
    <div className="flex flex-wrap items-end gap-3">
      <AdminSearchForm method="get" action="/admin/orders" role="search" className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
        {active !== 'all' ? <input type="hidden" name="status" value={active} /> : null}
        {review ? <input type="hidden" name="review" value="1" /> : null}
        <label className="grid min-w-[14rem] flex-1 gap-1 text-[13px] font-medium text-ink-2">Find an order
          <input className={inputClass} type="search" name="q" defaultValue={q} placeholder="Order number or customer mobile" minLength={3} maxLength={40} autoComplete="off" />
        </label>
        {branches?.length ? <label className="grid gap-1 text-[13px] font-medium text-ink-2">Branch
          <select className={selectClass} name="branch" defaultValue={branch}><option value="">All branches</option>{branches.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
        </label> : null}
        <button type="submit" className={buttonVariants({ variant: 'default' })}>Search</button>
        {q || branch ? <Link href={clearHref} className={buttonVariants({ variant: 'ghost' })}>Clear</Link> : null}
      </AdminSearchForm>
      <div className="flex flex-wrap gap-2">
        {counts && counts.review > 0 ? <Link href={keep({ review: '1' })} aria-current={review ? 'page' : undefined} className={buttonVariants({ variant: review ? 'default' : 'outline' })}>Address needs review <Badge tone="warning" className="ms-2">{shown(counts.review)}</Badge></Link> : null}
        <Link href={keep({})} aria-current={active === 'all' && !review ? 'page' : undefined} className={buttonVariants({ variant: active === 'all' && !review ? 'default' : 'outline' })}>All orders</Link>
        <Link href={keep({ status: 'cancelled' })} aria-current={active === 'cancelled' ? 'page' : undefined} className={buttonVariants({ variant: active === 'cancelled' ? 'default' : 'outline' })}>Cancelled</Link>
        <Link href={keep({ status: 'refunded' })} aria-current={active === 'refunded' ? 'page' : undefined} className={buttonVariants({ variant: active === 'refunded' ? 'default' : 'outline' })}>Refunded</Link>
      </div>
    </div>
  </div>;
}
