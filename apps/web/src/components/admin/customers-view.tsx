import type { CustomerList, OrderSource } from '@almina/contracts';
import { Badge, Card, EmptyState, FilterChips, StatGrid, StatTile } from './ui';
import { inputClass, buttonVariants } from './shadcn/styles';
import { UsersIcon, UserPlusIcon, EnvelopeIcon, BellIcon } from '@heroicons/react/24/outline';

const date = (value: string | null) => value ? new Intl.DateTimeFormat('en-AE', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(value)) : '—';
const known: Record<string, string> = { 'chatgpt.com': 'ChatGPT', meta: 'Meta ad (Facebook or Instagram)', ig: 'Instagram', google: 'Google', 'google.com': 'Google search', 'instagram.com': 'Instagram', 'l.instagram.com': 'Instagram', 'facebook.com': 'Facebook', 'm.facebook.com': 'Facebook', 'l.facebook.com': 'Facebook' };

/** Plain words for the shop owner. Not recorded is said as such: it is not the same as a direct visit. */
export function sourceText(source: OrderSource | null | undefined) {
  if (!source?.recorded) return 'Not recorded';
  const from = source.source ?? source.referrerDomain;
  return [from ? known[from] ?? from : null, source.campaign ? `campaign ${source.campaign}` : null, source.medium && !source.campaign ? source.medium : null].filter(Boolean).join(' · ');
}

export function OrderSourceNote({ source }: { source: OrderSource }) {
  return <p className="mb-3 mt-0 rounded-lg bg-fill px-4 py-3 text-[13px]"><strong>Where this order came from:</strong> {sourceText(source)}{source.recorded ? '.' : '. The shopper did not allow it, came directly, or ordered before this was saved.'}</p>;
}

export function CustomersView({ data, q, show }: { data: CustomerList; q: string; show: string }) {
  const { summary } = data;
  const href = (value: string) => `/admin/customers?${new URLSearchParams({ ...(value === 'all' ? {} : { show: value }), ...(q ? { q } : {}) })}`;
  return <>
    <StatGrid>
      <StatTile label="Customers with an account" value={String(summary.customers)} icon={<UsersIcon />} />
      <StatTile label="New in the last 7 days" value={String(summary.newThisWeek)} meta={`${summary.signedInThisWeek} signed in this week`} icon={<UserPlusIcon />} />
      <StatTile label="Allow offer emails" value={String(summary.emailOffers)} meta={`${summary.whatsappOffers} allow WhatsApp offers`} icon={<EnvelopeIcon />} />
      <StatTile label="Reminders waiting" value={String(summary.waitingReminders)} meta="Asked for by customers" icon={<BellIcon />} />
    </StatGrid>
    <form action="/admin/customers" className="mb-3 flex flex-wrap gap-2" role="search">
      {show !== 'all' ? <input type="hidden" name="show" value={show} /> : null}
      <input className={`${inputClass} max-w-sm`} type="search" name="q" defaultValue={q} maxLength={80} aria-label="Find a customer" placeholder="Name, email or phone" />
      <button className={buttonVariants({ variant: 'outline' })} type="submit">Find</button>
    </form>
    <FilterChips label="Show customers" items={[['all', 'Everyone'], ['ordered', 'Have ordered'], ['no-order', 'Signed in, never ordered'], ['offers', 'Allow offers']].map(([value, label]) => ({ label: label!, href: href(value!), active: show === value }))} />
    {data.items.length ? <Card title="Signed-in customers" description="Latest sign-in first. Orders include those placed as a guest with the same email.">
      <div className="overflow-x-auto"><table className="w-full min-w-[820px] border-collapse text-start text-[13px] [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-3 [&_td]:align-top [&_th]:px-3 [&_th]:py-2 [&_th]:text-start [&_th]:font-medium [&_th]:text-mute">
        <thead><tr><th scope="col">Customer</th><th scope="col">Last sign-in</th><th scope="col">Joined</th><th scope="col">Orders</th><th scope="col">Latest order</th><th scope="col">Offers</th></tr></thead>
        <tbody>{data.items.map(item => <tr key={item.id}>
          <td><strong className="block">{item.name ?? 'No name yet'}</strong><span className="block break-all">{item.email}</span>{item.mobile ? <bdi dir="ltr" className="block text-mute">{item.mobile}</bdi> : null}</td>
          <td>{date(item.lastLoginAt)}<span className="block text-mute">{item.provider === 'google' ? 'With Google' : item.provider === 'email' ? 'With an email code' : ''}</span></td>
          <td>{date(item.createdAt)}</td>
          <td>{item.orders ? <>{item.orders}<span className="block text-mute">AED {(item.spentMinor / 100).toFixed(2)}</span></> : <Badge>None yet</Badge>}</td>
          <td>{item.lastOrderAt ? <>{date(item.lastOrderAt)}<span className="block text-mute">From: {sourceText(item.lastOrderSource)}</span></> : '—'}</td>
          <td>{[item.emailOffers ? 'Email' : null, item.whatsappOffers ? 'WhatsApp' : null].filter(Boolean).join(', ') || 'No'}</td>
        </tr>)}</tbody>
      </table></div>
    </Card> : <EmptyState title={q || show !== 'all' ? 'No customer matches' : 'No customer has signed in yet'}>{q || show !== 'all' ? 'Try another search or show everyone.' : 'Customers appear here after their first sign-in.'}</EmptyState>}
  </>;
}
