import type { OrderSources } from '@almina/contracts';
import { cn } from './cn';

const aed = (minor: number) => new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 2 }).format(minor / 100);
type Totals = OrderSources['unrecorded'];
// Phones get stacked rows with labelled values, as the shared admin table does; wider screens scroll with the first column pinned.
const rowClass = 'block border-b border-line py-2.5 last:border-0 md:table-row md:py-0';
const headingClass = 'block pb-1 text-left font-medium [overflow-wrap:normal] md:table-cell md:py-3 md:pr-4 md:sticky md:left-0 md:bg-surface';
const cellClass = 'flex items-center justify-between gap-4 py-0.5 [overflow-wrap:normal] before:shrink-0 before:text-xs before:text-mute before:content-[attr(data-label)] md:table-cell md:py-3 md:pr-4 md:before:content-none';
// Tags can be 100 characters without a space: they wrap at a fixed width, and short ones are never split.
const tagClass = '[overflow-wrap:anywhere] md:inline-block md:w-max md:max-w-56';

function Cell({ label, number = false, children }: { label: string; number?: boolean; children: string }) {
  return <td data-label={label} className={cn(cellClass, number && 'whitespace-nowrap tabular-nums md:text-right')}><span className={cn('min-w-0 text-right md:[text-align:inherit]', !number && tagClass)}>{children}</span></td>;
}
function Figures({ row }: { row: Totals }) {
  return <>
    <Cell label="Orders" number>{row.orders.toLocaleString('en-AE')}</Cell>
    <Cell label="Order value" number>{aed(row.revenueMinor)}</Cell>
    <Cell label="Dispatched" number>{row.dispatchedOrders.toLocaleString('en-AE')}</Cell>
    <Cell label="Dispatched value" number>{aed(row.dispatchedRevenueMinor)}</Cell>
    <Cell label="Cancelled or refunded" number>{row.cancelledOrders.toLocaleString('en-AE')}</Cell>
  </>;
}

/** Orders and order value by the marketing source saved on each order. */
export function OrderSourcesTable({ sources, days }: { sources: OrderSources; days: number }) {
  const { rows, other, unrecorded } = sources;
  const recorded = rows.reduce((sum, row) => sum + row.orders, other.orders);
  const total = recorded + unrecorded.orders;
  const shown = (row: Totals) => row.orders + row.cancelledOrders > 0;
  const combined = [
    ...(shown(other) ? [{ title: `Other recorded sources (${other.sources})`, totals: other }] : []),
    ...(shown(unrecorded) ? [{ title: 'No source recorded', totals: unrecorded }] : []),
  ];
  return <article className="rounded-xl bg-surface border border-line p-5 lg:col-span-2" aria-label="Orders by marketing source">
    <h3 className="mb-1 text-base">Orders by marketing source</h3>
    <p className="mb-4 text-xs">Retail orders placed in the last {days} days. A source was recorded for {recorded} of {total}. Only shoppers who allowed it are recorded, so “No source recorded” also contains campaign sales. Orders and value leave out cancelled, refunded and unpaid card orders; value is the order total at placement, before partial refunds.</p>
    {rows.length + combined.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Marketing source figures"><table className="block w-full text-left text-sm md:table md:min-w-[760px]">
      <thead className="hidden md:table-header-group"><tr className="border-b text-xs [&_th]:[overflow-wrap:normal]">
        <th scope="col" className="py-2 pr-4 font-medium md:sticky md:left-0 md:bg-surface">Source</th><th scope="col" className="py-2 pr-4 font-medium">Medium</th><th scope="col" className="py-2 pr-4 font-medium">Campaign</th>
        <th scope="col" className="py-2 pr-4 text-right font-medium">Orders</th><th scope="col" className="py-2 pr-4 text-right font-medium">Order value</th><th scope="col" className="py-2 pr-4 text-right font-medium">Dispatched</th><th scope="col" className="py-2 pr-4 text-right font-medium">Dispatched value</th><th scope="col" className="py-2 pr-4 text-right font-medium">Cancelled or refunded</th>
      </tr></thead>
      <tbody className="block md:table-row-group">
        {rows.map(row => <tr key={JSON.stringify([row.source, row.medium, row.campaign, row.referral])} className={rowClass}>
          <th scope="row" className={headingClass}><span className={tagClass}>{row.source ?? 'Not tagged'}</span>{row.referral ? <span className="block text-xs font-normal">Referring site</span> : null}</th>
          <Cell label="Medium">{row.medium ?? '—'}</Cell><Cell label="Campaign">{row.campaign ?? '—'}</Cell><Figures row={row} />
        </tr>)}
        {combined.map(({ title, totals }) => <tr key={title} className={rowClass}>
          <th scope="row" className={headingClass}>{title}</th>
          {/* Combined rows have no single medium or campaign. */}
          <td className="hidden md:table-cell" /><td className="hidden md:table-cell" /><Figures row={totals} />
        </tr>)}
      </tbody>
    </table></div> : <p className="text-sm">No orders in this period yet.</p>}
  </article>;
}
