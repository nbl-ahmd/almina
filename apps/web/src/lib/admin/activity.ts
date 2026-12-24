import { activityAreas, activityKinds, addDays, uaeDay, type ActivityCounts, type ActivityKind, type ActivitySummary } from '@almina/contracts';

export type ActivityArea = (typeof activityAreas)[number];
export const activityPeriods = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']] as const;
type PeriodName = (typeof activityPeriods)[number][0] | 'day';
/** What the page shows, read from its address. Anything unreadable falls back to the last 7 days, never to an error page. */
export type ActivityView = { period: PeriodName; from: string; to: string; today: string; actor?: string | undefined; area?: ActivityArea | undefined; kind?: ActivityKind | undefined; before?: string | undefined };

const identifier = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value) ? value : undefined;
export function readActivityView(query: Record<string, unknown>, now = Date.now()): ActivityView {
  const today = uaeDay(now), day = typeof query.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.day) && !Number.isNaN(Date.parse(query.day)) && addDays(query.day, 0) === query.day && query.day <= today ? query.day : undefined;
  // `days` is the address this page used before; those links keep working ('1' was the shortest choice then).
  const asked = query.period ?? (query.days === '1' ? 'today' : query.days);
  const period: PeriodName = day && (asked === 'day' || asked === undefined) ? 'day' : activityPeriods.find(([name]) => name === asked)?.[0] ?? '7';
  const [from, to] = period === 'day' ? [day!, day!] : period === 'today' ? [today, today] : period === 'yesterday' ? [addDays(today, -1), addDays(today, -1)] : [addDays(today, 1 - Number(period)), today];
  return { period, from, to, today, actor: identifier(query.actor), area: activityAreas.find(area => area === query.area), kind: activityKinds.find(kind => kind === query.kind), before: identifier(query.before) };
}
/** The address of the same view with some choices changed. Moving to another view always starts at its newest records. */
export function activityHref(view: ActivityView, change: { period?: string; day?: string; actor?: string | undefined; area?: string | undefined; kind?: ActivityKind | undefined; before?: string } = {}, hash = '') {
  const next = { ...view, before: undefined, ...change }, params = new URLSearchParams();
  if (change.day) { params.set('period', 'day'); params.set('day', change.day); }
  else { params.set('period', next.period); if (next.period === 'day') params.set('day', view.from); }
  for (const name of ['actor', 'area', 'kind', 'before'] as const) if (next[name]) params.set(name, next[name]);
  return `/admin/activity?${params}${hash}`;
}
export function activityParams(view: ActivityView, entries = false) {
  const params = new URLSearchParams({ from: view.from, to: view.to });
  for (const name of entries ? ['actor', 'area', 'kind', 'before'] as const : ['actor', 'area'] as const) if (view[name]) params.set(name, view[name]);
  return params;
}
export const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const uaeTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });

export const areaLabels: Record<ActivityArea, string> = { products: 'Products', categories: 'Categories', banners: 'Banners', orders: 'Orders', accounts: 'Accounts', whatsapp: 'WhatsApp', marketing: 'Marketing', settings: 'Settings', other: 'Other' };
const otherWork = [['categories', 'category', 'categories'], ['banners', 'banner', 'banners'], ['accounts', 'account', 'accounts'], ['whatsapp', 'WhatsApp', 'WhatsApp'], ['marketing', 'marketing', 'marketing'], ['settings', 'setting', 'settings'], ['other', 'other', 'other']] as const;
/** Work outside products and orders: the total, and what it is made of. */
export function otherChanges(counts: ActivityCounts) {
  const parts = otherWork.filter(([key]) => counts[key] > 0);
  return { total: parts.reduce((sum, [key]) => sum + counts[key], 0), detail: parts.map(([key, one, many]) => `${counts[key]} ${counts[key] === 1 ? one : many}`).join(', ') };
}
/** Days before recording began hold no information, so they are left out rather than shown as days without work. */
export function recordedDays(summary: ActivitySummary) {
  if (!summary.recordedSince) return [];
  const since = uaeDay(new Date(summary.recordedSince));
  return summary.days.filter(day => day.day >= since);
}

const csvCell = (value: string | number) => typeof value === 'number' ? String(value) : `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
const csvColumns: [string, keyof ActivityCounts][] = [['Products added', 'added'], ['Products imported by file', 'imported'], ['Different products edited', 'edited'], ['Times edits were saved', 'editSaves'],
  ['Different products with photos changed', 'photos'], ['Different products shown or hidden', 'visibility'], ['Different products removed', 'removed'], ['Different products in total', 'products'], ['Product saves', 'productSaves'],
  ['Different orders handled', 'orders'], ['Order steps', 'orderSteps'], ['Category changes', 'categories'], ['Banner changes', 'banners'], ['Account changes', 'accounts'], ['WhatsApp', 'whatsapp'], ['Marketing', 'marketing'],
  ['Settings', 'settings'], ['Other', 'other'], ['Refused attempts', 'refused'], ['Sign-ins', 'signIns'], ['Added, product not recorded', 'unlinkedAdds'], ['Bulk changes, number not recorded', 'uncountedBulk']];
/** One row per person per day. Staff names and counts only. */
export function activityCsv(summary: ActivitySummary) {
  const rows = summary.days.flatMap(day => day.people.map(person => [day.day, person.name + (person.storeAccount ? ' (store account)' : ''), ...csvColumns.map(([, key]) => person.counts[key]), uaeTime(person.firstAt), uaeTime(person.lastAt)]));
  return [['Date (UAE)', 'Staff member', ...csvColumns.map(([label]) => label), 'First record', 'Last record'], ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
}
