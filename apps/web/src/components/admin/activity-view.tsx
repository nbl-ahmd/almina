import Link, { AdminSearchForm } from './link';
import { activityAreas, type StaffActivityEntry, type StaffActivityPage } from '@almina/contracts';
import { Badge, Card, EmptyState } from './ui';
import { inputClass, selectClass } from './shadcn/styles';
import { editorHref } from '../../lib/admin/catalogue-links';

const areaLabels: Record<(typeof activityAreas)[number], string> = { products: 'Products', categories: 'Categories', banners: 'Banners', orders: 'Orders', accounts: 'Accounts',
  whatsapp: 'WhatsApp', marketing: 'Marketing', settings: 'Settings', other: 'Other' };
const dubai = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dubai' });
const shown = (value: string | number | boolean | null) => value === null ? '—' : typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
const fieldLabels: Record<string, string> = { price: 'price', salePrice: 'offer price', sale: 'offer', stock: 'stock', disabled: 'hidden', published: 'live', name: 'name', category: 'category', status: 'status' };

function Target({ entry }: { entry: StaffActivityEntry }) {
  if (!entry.targetId) return <span className="text-mute">—</span>;
  const href = entry.area === 'orders' ? `/admin/orders/${entry.targetId}` : entry.area === 'products' ? editorHref(entry.targetId) : null;
  return href ? <Link href={href} className="underline">Open</Link> : <span className="text-mute">—</span>;
}

/** The basic list, shown only while the API does not serve the daily counts yet (see activity-insights.tsx).
 *  What each person did, newest first. Read-only; owners only (the server refuses everyone else). */
export function ActivityView({ page, query }: { page: StaffActivityPage; query: { actor?: string | undefined; area?: string | undefined; days: string } }) {
  const keep = (extra: Record<string, string>) => `/admin/activity?${new URLSearchParams({ days: query.days, ...(query.actor ? { actor: query.actor } : {}), ...(query.area ? { area: query.area } : {}), ...extra })}`;
  return <div className="grid gap-4">
    <Card title="People" description={`Changes made in the last ${page.days} days, not counting sign-ins. Choose a person to see only their work.`}>
      {page.people.length ? <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {page.people.map(person => <li key={person.id}><Link href={keep({ actor: person.id })} aria-current={query.actor === person.id ? 'true' : undefined}
          className="grid min-h-11 gap-0.5 rounded-lg border border-line bg-surface px-4 py-3 no-underline hover:border-ink-2 aria-[current=true]:border-ink">
          <span className="text-sm font-semibold text-ink">{person.name}</span>
          <span className="text-xs text-mute">{person.count} change{person.count === 1 ? '' : 's'} · last {dubai(person.lastAt)}</span></Link></li>)}
      </ul> : <p className="m-0 text-sm text-mute">Nothing recorded in this period yet. Recording started when this page was added.</p>}
    </Card>
    <Card title="Activity" flush>
      <AdminSearchForm method="get" action="/admin/activity" className="flex flex-wrap items-end gap-3 border-b border-line p-4">
        <label className="grid gap-1 text-xs text-mute">Area<select name="area" defaultValue={query.area ?? ''} className={selectClass}><option value="">All areas</option>
          {activityAreas.map(area => <option key={area} value={area}>{areaLabels[area]}</option>)}</select></label>
        <label className="grid gap-1 text-xs text-mute">Period<select name="days" defaultValue={query.days} className={selectClass}>
          {[['1', 'Today and yesterday'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {query.actor ? <input type="hidden" name="actor" value={query.actor} /> : null}
        <button className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-white">Show</button>
        {query.actor ? <Link href={keep({ actor: '' }).replace('&actor=', '')} className="text-sm underline">Everyone</Link> : null}
      </AdminSearchForm>
      {page.items.length ? <div className="overflow-x-auto"><table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">Staff activity, newest first</caption>
        <thead><tr>{['When', 'Who', 'What', 'Details', ''].map(label => <th key={label} scope="col" className="whitespace-nowrap bg-soft px-4 py-3 text-left text-xs font-semibold text-mute">{label}</th>)}</tr></thead>
        <tbody>{page.items.map(entry => <tr key={entry.id} className="border-t border-line align-top">
          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{dubai(entry.at)}</td>
          <td className="px-4 py-2.5"><span className="font-medium">{entry.actorName}</span>{entry.storeAccount ? <span className="ml-1 text-xs text-mute">(store account)</span> : null}</td>
          <td className="px-4 py-2.5">{entry.action}{entry.outcome === 'refused' ? <Badge tone="danger" className="ml-2 normal-case">Refused</Badge> : null}</td>
          <td className="px-4 py-2.5 text-ink-2">{entry.changes.length ? entry.changes.map(change => `${fieldLabels[change.field] ?? change.field}: ${shown(change.from)} → ${shown(change.to)}`).join('; ')
            : entry.fields.length ? `Fields: ${entry.fields.slice(0, 8).join(', ')}` : '—'}</td>
          <td className="px-4 py-2.5"><Target entry={entry} /></td></tr>)}</tbody></table></div>
        : <div className="p-4"><EmptyState title="No activity found">Try another person, area or period.</EmptyState></div>}
      {page.next ? <p className="m-0 border-t border-line p-4 text-sm"><Link href={keep({ before: page.next })} className="underline">Older activity</Link></p> : null}
    </Card>
  </div>;
}

/** Shown to administrators while no owner has been designated, so the log is private to nobody-yet rather than open to all. */
export function ActivitySetup({ staffId }: { staffId: string }) {
  return <Card title="Activity is private to the owner" description="No owner has been designated yet, so nobody can open this page.">
    <ol className="m-0 grid gap-2 pl-5 text-sm">
      <li>Sign in as the owner and copy the account identifier below.</li>
      <li>On the API service (Render), add the setting <code>OWNER_STAFF_IDS</code> with that identifier. Several owners are separated by commas.</li>
      <li>Redeploy. Activity and the staff account list then open for owners only.</li>
    </ol>
    <label className="mt-3 grid gap-1 text-xs text-mute">The identifier of this account<input readOnly value={staffId} className={inputClass} /></label>
  </Card>;
}
