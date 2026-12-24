import type { ReactNode } from 'react';
import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
import { activityAreas, uaeDay, type ActivityCounts, type ActivityEntries, type ActivityEntry, type ActivityKind, type ActivitySummary, type StaffActivityPage } from '@almina/contracts';
import { AdminError, adminRead, adminReadIfServed } from '../../lib/server/admin/gateway';
import { activityCsv, activityHref, activityParams, activityPeriods, areaLabels, longDay, otherChanges, recordedDays, uaeTime, type ActivityView as View } from '../../lib/admin/activity';
import { editorHref } from '../../lib/admin/catalogue-links';
import Link, { AdminSearchForm } from './link';
import { ActivityView } from './activity-view';
import { ActivityChart, DownloadCsv, ScrollToChanges } from './activity-tools';
import { ReloadReport } from './dashboard-charts';
import { inputClass, labelClass, selectClass } from './shadcn/styles';
import { Badge, Callout, Card, EmptyState, FilterChips, StatTile, buttonVariants, cn } from './ui';

const number = (value: number) => value.toLocaleString('en-AE');
const times = (value: number, one: string, many = one + 's') => `${number(value)} ${value === 1 ? one : many}`;
const kindLabels: Record<ActivityKind, string> = { added: 'Added', edited: 'Edited', photos: 'Photos', visibility: 'Shown or hidden', removed: 'Removed', imported: 'Imported', orders: 'Orders', refused: 'Refused' };

/** Reads both halves of the page together. A failed half is reported in its place, so the other stays usable. */
export async function ActivityInsights({ view }: { view: View }) {
  const failed = (error: unknown) => { if (error instanceof AdminError) return error; throw error; };
  const [summary, entries] = await Promise.all([
    adminReadIfServed('activity/summary', activityParams(view)).then(value => value as ActivitySummary | undefined).catch(failed),
    adminReadIfServed('activity/entries', activityParams(view, true)).then(value => value as ActivityEntries | undefined).catch(failed),
  ]);
  // The website can go live minutes before the API. Until then the earlier page answers.
  if (summary === undefined || entries === undefined) {
    const days = view.period === '30' || view.period === '90' ? view.period : '7';
    const page = await adminRead('activity', new URLSearchParams({ days, ...(view.actor ? { actor: view.actor } : {}), ...(view.area ? { area: view.area } : {}), ...(view.before ? { before: view.before } : {}) })) as StaffActivityPage;
    return <><Callout role="status" tone="warning"><p>Daily counts are being updated and will appear here in a few minutes. Until then this is the basic list for the last {days} days.</p><ReloadReport /></Callout>
      <ActivityView page={page} query={{ actor: view.actor, area: view.area, days }} /></>;
  }
  const good = summary instanceof AdminError ? null : summary;
  return <>
    <Filters view={view} staff={good?.staff ?? []} />
    {good ? <Summary view={view} summary={good} /> : <Callout role="alert" tone="danger"><p>The counts could not be loaded. No activity was lost.</p><ReloadReport /></Callout>}
    {entries instanceof AdminError ? <Callout role="alert" tone="danger"><p>The list of changes could not be loaded. No activity was lost.</p><ReloadReport /></Callout> : <Entries view={view} entries={entries} staff={good?.staff ?? []} />}
  </>;
}

export function ActivitySkeleton() {
  const block = 'animate-pulse rounded-xl bg-fill motion-reduce:animate-none';
  return <div role="status"><span className="sr-only">Loading staff activity…</span><div aria-hidden="true" className="grid gap-4"><div className={cn(block, 'h-28')} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map(item => <div key={item} className={cn(block, 'h-32')} />)}</div><div className={cn(block, 'h-72')} /></div></div>;
}

function Filters({ view, staff }: { view: View; staff: ActivitySummary['staff'] }) {
  const chosen = staff.find(person => person.id === view.actor);
  return <section aria-label="Choose what to show">
    <FilterChips label="Period" items={activityPeriods.map(([period, label]) => ({ label, href: activityHref(view, { period }), active: view.period === period }))} />
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <AdminSearchForm key={activityHref(view)} method="get" action="/admin/activity" className="grid w-full grid-cols-2 items-end gap-3 sm:flex sm:w-auto sm:flex-wrap">
        <input type="hidden" name="period" value={view.period} />{view.period === 'day' ? <input type="hidden" name="day" value={view.from} /> : null}{view.kind ? <input type="hidden" name="kind" value={view.kind} /> : null}
        <label className={cn(labelClass, 'sm:w-52')}>Staff member<select name="actor" defaultValue={view.actor ?? ''} className={selectClass}><option value="">Everyone</option>
          {view.actor && !chosen ? <option value={view.actor}>Chosen person</option> : null}
          {staff.map(person => <option key={person.id} value={person.id}>{person.name}{person.storeAccount ? ' (store account)' : ''}</option>)}</select></label>
        <label className={cn(labelClass, 'sm:w-40')}>Area<select name="area" defaultValue={view.area ?? ''} className={selectClass}><option value="">All areas</option>{activityAreas.map(area => <option key={area} value={area}>{areaLabels[area]}</option>)}</select></label>
        <button className={buttonVariants({ variant: 'outline' })}>Apply</button>
        {view.actor || view.area || view.kind ? <Link href={activityHref(view, { actor: undefined, area: undefined, kind: undefined })} className={buttonVariants({ variant: 'ghost' })}>Clear filters</Link> : null}
      </AdminSearchForm>
      <AdminSearchForm key={`day-${view.from}`} method="get" action="/admin/activity" className="flex items-end gap-3 max-sm:w-full sm:ml-auto">
        <input type="hidden" name="period" value="day" />{view.actor ? <input type="hidden" name="actor" value={view.actor} /> : null}{view.area ? <input type="hidden" name="area" value={view.area} /> : null}
        <label className={cn(labelClass, 'max-sm:flex-1')}>A specific day<input type="date" name="day" required max={view.today} defaultValue={view.from === view.to ? view.from : ''} className={inputClass} /></label>
        <button className={buttonVariants({ variant: 'outline' })}>Show day</button>
      </AdminSearchForm>
    </div>
  </section>;
}

function Summary({ view, summary }: { view: View; summary: ActivitySummary }) {
  const { totals } = summary, days = recordedDays(summary), oneDay = view.from === view.to, since = summary.recordedSince ? uaeDay(new Date(summary.recordedSince)) : null;
  const other = otherChanges(totals), idle = view.actor || view.area ? [] : summary.staff.filter(person => !summary.people.some(row => row.id === person.id && row.counts.changes));
  const range = oneDay ? longDay(view.from) : `${longDay(view.from)} to ${longDay(view.to)}`, who = view.actor ? summary.staff.find(person => person.id === view.actor)?.name ?? 'Chosen person' : 'All staff';
  const download = summary.people.length ? <DownloadCsv csv={activityCsv(summary)} name={`staff-activity-${view.from}-to-${view.to}.csv`} /> : undefined;
  return <>
    <div className="mb-3 text-[13px] text-mute" role="status"><strong className="font-semibold text-ink">{who}</strong> · {range}, UAE time{view.area ? ` · ${areaLabels[view.area]} only` : ''}</div>
    {!since || since > view.to ? <Callout><p>{since ? `No records exist for this period. Recording started on ${longDay(since)}, so this does not mean that nobody worked.` : 'Nothing has been recorded yet. Changes made by staff will appear here.'}</p></Callout> : <>
    {since > view.from ? <Callout><p>Recording started on {longDay(since)}, so this period is only counted from that day.</p></Callout> : null}
    <ul className="m-0 mb-4 grid list-none grid-cols-2 gap-3 p-0 sm:gap-4 xl:grid-cols-4 max-sm:[&_a]:px-4">
      <StatTile href={activityHref(view, { kind: 'added' }, '#changes')} label="Products added" count={totals.added} meta={totals.imported ? `Plus ${number(totals.imported)} from import files` : 'New products entered one by one'} />
      <StatTile href={activityHref(view, { kind: 'edited' }, '#changes')} label="Products edited" count={totals.edited} meta={`Different products, saved ${times(totals.editSaves, 'time')}`} />
      <StatTile href={activityHref(view, { kind: 'removed' }, '#changes')} label="Products removed" count={totals.removed} meta="Taken off the shop and archived" />
      <StatTile href={activityHref(view, { kind: 'orders' }, '#changes')} label="Orders handled" count={totals.orders} meta={`Different orders, ${times(totals.orderSteps, 'step')}`} />
    </ul>
    <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-surface p-5 text-[13px] shadow-card md:grid-cols-3 xl:grid-cols-6">
      {([['Different products', `${totals.unlinkedAdds || totals.uncountedBulk ? 'At least ' : ''}${number(totals.products)}`, 'touched in any way'], ['Product saves', number(totals.productSaves), 'every save, photo set and show or hide'],
        ['Photos changed', number(totals.photos), 'different products'], ['Shown or hidden', number(totals.visibility), 'different products'],
        ['Other work', number(other.total), other.detail || 'categories, banners, settings'], ['Refused attempts', number(totals.refused), `${times(totals.signIns, 'sign-in')} recorded`]] as const).map(([label, value, note]) => <div key={label} className="min-w-0">
        <dt className="text-mute">{label}</dt><dd className="m-0 text-lg font-semibold tabular-nums text-ink">{value}</dd><dd className="m-0 text-xs text-mute">{note}</dd></div>)}
    </dl>
    {!oneDay && days.length > 1 && totals.changes ? <Card title="Work per day"><ActivityChart points={days.map(day => ({ label: longDay(day.day).split(' ').slice(1, 3).join(' '), full: longDay(day.day), added: day.counts.added, edited: day.counts.edited, changes: day.counts.changes }))} /></Card> : null}
    <Card flush title="By staff member" description={oneDay ? 'What each person did on this day. Select a number to see the changes behind it.' : 'Totals for the whole period. A product edited on several days is counted once here.'}
      aside={oneDay ? download : undefined}>
      {summary.people.length ? <CountTable caption={`Work by staff member, ${range}`} first="Staff member" last={oneDay ? 'Active' : 'Last active'}>
        <tbody className="max-lg:block">{summary.people.map(person => <CountRow key={person.id} counts={person.counts} href={kind => activityHref(view, { actor: person.id, kind }, '#changes')}
          last={oneDay ? `${uaeTime(person.firstAt)} to ${uaeTime(person.lastAt)}` : <>{longDay(uaeDay(new Date(person.lastAt)))}<small className="block text-xs text-mute">worked on {times(person.activeDays, 'day')}</small></>} lastLabel={oneDay ? 'Active' : 'Last active'}>
          <Link href={activityHref(view, { actor: person.id })} className="font-semibold text-ink underline underline-offset-2">{person.name}</Link>{person.storeAccount ? <small className="block text-xs font-normal text-mute">Store account, shared login</small> : null}</CountRow>)}</tbody>
      </CountTable> : <EmptyState icon={<ClipboardDocumentListIcon />} title="No work recorded">Nobody made a change that matches this period and these filters. Try a longer period.</EmptyState>}
      {summary.people.length && idle.length ? <p className="m-0 border-t border-line px-5 py-3 text-[13px] text-mute">No changes recorded: {idle.map(person => person.name).join(', ')}.</p> : null}
    </Card>
    {!oneDay && summary.people.length ? <DayByDay view={view} days={days} download={download} /> : null}
    <Notes totals={totals} /></>}
  </>;
}

function DayByDay({ view, days, download }: { view: View; days: ActivitySummary['days']; download: ReactNode }) {
  const worked = days.filter(day => day.people.length).reverse(), first = worked.slice(0, 7), rest = worked.slice(7);
  const table = (rows: typeof worked, caption: string) => <CountTable caption={caption} first="Staff member" last="Active">{rows.map(day => <tbody key={day.day} className="border-t border-line max-lg:block">
    <tr className="bg-soft max-lg:block"><th scope="rowgroup" colSpan={11} className="px-5 py-2.5 text-left text-[13px] font-semibold max-lg:block">
      <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span>{longDay(day.day)}</span>
        <span className="font-normal text-mute">{day.counts.added} added · {day.counts.edited} edited · {times(day.counts.changes, 'change')} <Link href={activityHref(view, { day: day.day })} className="ml-2 inline-flex items-center text-ink underline underline-offset-2 max-md:min-h-11">Open day<span className="sr-only"> {longDay(day.day)}</span></Link></span></span></th></tr>
    {day.people.map(person => <CountRow key={person.id} counts={person.counts} href={kind => activityHref(view, { day: day.day, actor: person.id, kind }, '#changes')} last={`${uaeTime(person.firstAt)} to ${uaeTime(person.lastAt)}`} lastLabel="Active">
      <Link href={activityHref(view, { day: day.day, actor: person.id })} className="font-medium text-ink underline underline-offset-2">{person.name}</Link></CountRow>)}</tbody>)}</CountTable>;
  return <Card flush title="Day by day" description="Each person's work on each day, newest first. Days without any recorded work are left out." aside={download}>
    {table(first, 'Work per day and staff member')}
    {rest.length ? <details className="border-t border-line"><summary className="flex min-h-11 cursor-pointer items-center px-5 text-[13px] font-medium text-ink">Show {times(rest.length, 'earlier day')}</summary>{table(rest, 'Earlier days')}</details> : null}
  </Card>;
}

const columns = ['Added', 'Edited', 'Photos', 'Shown or hidden', 'Removed', 'Different products', 'Product saves', 'Orders', 'Other work'] as const;
function CountTable({ caption, first, last, children }: { caption: string; first: string; last: string; children: ReactNode }) {
  return <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ink" tabIndex={0} role="region" aria-label={caption}><table className="w-full border-collapse text-[13px] max-lg:block"><caption className="sr-only">{caption}</caption>
    <thead className="max-lg:hidden"><tr className="bg-soft text-xs text-mute"><th scope="col" className="px-5 py-3 text-left font-semibold">{first}</th>{columns.map(label => <th key={label} scope="col" className="break-normal px-2.5 py-3 text-right font-semibold [overflow-wrap:normal]">{label}</th>)}<th scope="col" className="px-5 py-3 text-right font-semibold">{last}</th></tr></thead>
    {children}</table></div>;
}
/** One person's counts: a table row, and below 1024px a card that names each number and leaves out the zeros. */
function CountRow({ counts, href, last, lastLabel, children }: { counts: ActivityCounts; href: (kind: ActivityKind) => string; last: ReactNode; lastLabel: string; children: ReactNode }) {
  const other = otherChanges(counts);
  const cells: [label: string, value: number, note: string | null, kind: ActivityKind | null][] = [
    ['Added', counts.added, counts.imported ? `+${number(counts.imported)} imported` : null, 'added'], ['Edited', counts.edited, counts.editSaves ? `saved ${times(counts.editSaves, 'time')}` : null, 'edited'],
    ['Photos', counts.photos, null, 'photos'], ['Shown or hidden', counts.visibility, null, 'visibility'], ['Removed', counts.removed, null, 'removed'], ['Different products', counts.products, null, null], ['Product saves', counts.productSaves, null, null],
    ['Orders', counts.orders, counts.orderSteps ? times(counts.orderSteps, 'step') : null, 'orders'], ['Other work', other.total, other.detail || null, null]];
  // On a phone each number is a small tile, and the whole tile is the link.
  const cell = 'max-lg:relative max-lg:p-0 max-lg:text-left max-lg:before:block max-lg:before:text-xs max-lg:before:text-mute max-lg:before:content-[attr(data-label)]';
  return <tr className="border-t border-line align-top max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-3 max-lg:px-5 max-lg:py-4 sm:max-lg:grid-cols-4">
    <th scope="row" className="px-5 py-3 text-left font-normal max-lg:col-span-full max-lg:p-0 max-lg:text-sm">{children}</th>
    {cells.map(([label, value, note, kind]) => <td key={label} data-label={label} className={cn('px-2.5 py-3 text-right tabular-nums max-lg:min-h-11', cell, !value && !note && 'max-lg:hidden')}>
      {value && kind ? <Link href={href(kind)} className="font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink max-lg:text-base max-lg:after:absolute max-lg:after:inset-0">{number(value)}<span className="sr-only"> {label.toLowerCase()}, show the changes</span></Link> : <span className={cn(value ? 'text-ink' : 'text-faint', 'max-lg:text-base')}>{number(value)}</span>}
      {note ? <small className={cn('block text-[11px] leading-4 text-mute', label !== 'Other work' && 'whitespace-nowrap')}>{note}</small> : null}</td>)}
    <td data-label={lastLabel} className={cn('whitespace-nowrap px-5 py-3 text-right tabular-nums max-lg:col-span-full', cell)}>{last}</td></tr>;
}

function Notes({ totals }: { totals: ActivityCounts }) {
  const gaps = [totals.unlinkedAdds ? `${times(totals.unlinkedAdds, 'added product was', 'added products were')} recorded without saying which product it was. They are in “added”, but not in “different products”, and their entries have no product link.` : null,
    totals.uncountedBulk ? `${times(totals.uncountedBulk, 'bulk change or import was', 'bulk changes or imports were')} recorded without the number of products, so those products are missing from the counts.` : null].filter(Boolean);
  return <details className="group mb-4 rounded-xl bg-surface shadow-card" open={gaps.length > 0}><summary className="flex min-h-11 cursor-pointer items-center px-5 text-[13px] font-semibold text-ink">How these numbers are counted</summary>
    <ul className="m-0 grid gap-1.5 px-5 pb-5 pl-9 text-[13px] leading-5 text-mute">
      {gaps.map(text => <li key={text} className="text-warn">{text}</li>)}
      <li>Added, edited, photos, shown or hidden and removed count different products. Saving one product five times is one edited product, saved five times.</li>
      <li>Adding a product with photos and publishing it is one added product. It also counts under photos and shown or hidden, but not under edited.</li>
      <li>One press of Save can record up to three product saves: the details, the photos and the visibility.</li>
      <li>Days run from midnight to midnight in the UAE. Opening pages, previews and checks of import files are not counted.</li>
      <li>Refused attempts include only those that reached the server. The website stops most of them earlier, and those are not recorded. Changes that failed because of a mistake in the form are not recorded either.</li>
      <li>A store account is shared by everyone at that branch, so its numbers belong to the store, not to one person.</li></ul></details>;
}

const fieldLabels: Record<string, string> = { price: 'Price', salePrice: 'Offer price', sale: 'Offer', stock: 'Stock', disabled: 'Hidden', published: 'Published', name: 'Name', category: 'Category', status: 'Status', brand: 'Brand', productType: 'Type', vat: 'VAT', barcode: 'Barcode',
  gtin: 'GTIN', featured: 'Featured', strength: 'Strength', packLabel: 'Pack', description: 'description', summary: 'summary', ingredients: 'ingredients', usage: 'usage', warnings: 'warnings', storage: 'storage', seoTitle: 'search title', seoDescription: 'search description',
  subcategory: 'subcategory', placements: 'extra categories', saleUnit: 'sale unit', productForm: 'form', manufacturer: 'manufacturer', audience: 'who can buy', familyKey: 'product family', googleApproved: 'Google listing', metaApproved: 'Meta listing', inStoreAvailable: 'in-store availability' };
const shown = (value: string | number | boolean | null) => value === null || value === '' ? 'empty' : typeof value === 'boolean' ? value ? 'yes' : 'no' : String(value);

function Details({ entry }: { entry: ActivityEntry }) {
  const others = entry.changedFields?.map(field => fieldLabels[field]?.toLowerCase() ?? field) ?? [];
  if (!entry.changes.length && !others.length) return entry.changedFields && entry.outcome === 'done' ? <p className="m-0 text-xs text-mute">Saved without changing a tracked field</p> : null;
  return <ul className="m-0 grid list-none gap-0.5 p-0 text-[13px] text-ink-2">
    {entry.changes.map(change => <li key={change.field} className="break-words"><span className="text-mute">{fieldLabels[change.field] ?? change.field}:</span> {change.field === 'status' && change.from === null ? shown(change.to) : <>{shown(change.from)} <span aria-hidden="true">→</span><span className="sr-only">changed to</span> <strong className="font-semibold text-ink">{shown(change.to)}</strong></>}</li>)}
    {others.length ? <li className="text-mute">Also changed: {others.join(', ')}</li> : null}</ul>;
}
function Targets({ entry }: { entry: ActivityEntry }) {
  const more = (entry.productCount ?? 0) - entry.targets.length;
  if (!entry.targets.length) return entry.productCount !== null ? <p className="m-0 text-[13px] text-mute">{times(entry.productCount, 'product')}</p>
    : entry.outcome !== 'done' ? null : entry.action === 'Added a product' ? <p className="m-0 text-xs text-mute">Which product was not recorded</p>
    : /several products|^Imported/.test(entry.action) ? <p className="m-0 text-xs text-mute">The number of products was not recorded</p> : null;
  return <p className="m-0 break-words text-[13px]">{entry.targets.map((target, index) => {
    const label = target.type === 'order' ? target.label ? `Order ${target.label}` : target.open ? 'Order without a number' : 'Order no longer available' : target.label ?? 'Name not available';
    const href = target.open && target.type === 'product' ? editorHref(target.id) : target.open && target.type === 'order' ? `/admin/orders/${target.id}` : null;
    return <span key={target.id}>{index ? ', ' : ''}{href ? <Link href={href} className="font-medium text-ink underline underline-offset-2">{label}</Link> : <span className="text-ink-2">{label}{target.type === 'product' ? ' (removed)' : ''}</span>}</span>;
  })}{more > 0 && entry.targets.length > 1 ? ` and ${number(more)} more` : ''}</p>;
}
function Entries({ view, entries, staff }: { view: View; entries: ActivityEntries; staff: ActivitySummary['staff'] }) {
  const groups = Map.groupBy(entries.items, entry => uaeDay(new Date(entry.at))), who = staff.find(person => person.id === view.actor)?.name;
  return <div id="changes" className="scroll-mt-24"><ScrollToChanges /><Card flush title={who ? `Changes by ${who}` : 'Changes'} description="Every recorded change, newest first, in UAE time.">
    <div className="px-5"><FilterChips label="Kind of change" items={[{ label: 'All', href: activityHref(view, { kind: undefined }, '#changes'), active: !view.kind }, ...(Object.keys(kindLabels) as ActivityKind[]).map(kind => ({ label: kindLabels[kind], href: activityHref(view, { kind }, '#changes'), active: view.kind === kind }))]} /></div>
    {groups.size ? [...groups].map(([day, items]) => <section key={day} aria-label={longDay(day)}>
      <h3 className="m-0 border-y border-line bg-soft px-5 py-2 text-[13px] font-semibold text-ink">{longDay(day)}</h3>
      <ul className="m-0 list-none p-0">{items.map(entry => <li key={entry.id} className="grid gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-0 md:grid-cols-[3.5rem_10rem_minmax(0,1fr)_minmax(0,1.2fr)]">
        <span className="flex gap-3 text-[13px] text-mute md:contents"><time dateTime={entry.at} className="shrink-0 whitespace-nowrap tabular-nums">{uaeTime(entry.at)}</time><span className="font-medium text-ink">{entry.actorName}{entry.storeAccount ? <small className="font-normal text-mute md:block"> store account</small> : null}</span></span>
        <div className="grid min-w-0 content-start gap-0.5"><p className="m-0 text-[13px] text-ink">{entry.action}{entry.outcome === 'refused' ? <Badge tone="danger" className="ml-2">Refused</Badge> : null}</p><Targets entry={entry} /></div>
        <Details entry={entry} /></li>)}</ul></section>)
      : <EmptyState icon={<ClipboardDocumentListIcon />} title="No changes to show">Try another kind of change, person, area or period.</EmptyState>}
    {view.before || entries.next ? <nav aria-label="Pages of changes" className="flex flex-wrap justify-between gap-3 border-t border-line p-4">
      {view.before ? <Link href={activityHref(view, {}, '#changes')} className={buttonVariants({ variant: 'outline' })}>Back to newest</Link> : <span />}
      {entries.next ? <Link href={activityHref(view, { before: entries.next }, '#changes')} className={buttonVariants({ variant: 'outline' })}>Older changes</Link> : null}</nav> : null}
  </Card></div>;
}
