import type { ReactNode } from 'react';
import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
import { activityAreas, uaeDay, type ActivityCounts, type ActivityEntries, type ActivityEntry, type ActivityKind, type ActivityProducts, type ActivitySummary, type StaffActivityPage } from '@almina/contracts';
import { AdminError, adminRead, adminReadIfServed } from '../../lib/server/admin/gateway';
import { activityCsv, activityHref, activityParams, activityPeriods, areaLabels, longDay, otherChanges, productParams, productStates, recordedDays, uaeTime, type ActivityView as View, type ProductList } from '../../lib/admin/activity';
import { editorHref } from '../../lib/admin/catalogue-links';
import Link, { AdminSearchForm } from './link';
import { ActivityView } from './activity-view';
import { ActivityChart, DownloadCsv, DownloadProducts, ScrollToList } from './activity-tools';
import { ReloadReport } from './dashboard-charts';
import { inputClass, labelClass, selectClass } from './shadcn/styles';
import { Badge, Callout, Card, EmptyState, FilterChips, StatTile, buttonVariants, cn } from './ui';

const number = (value: number) => value.toLocaleString('en-AE');
const times = (value: number, one: string, many = one + 's') => `${number(value)} ${value === 1 ? one : many}`;
const kindLabels: Record<ActivityKind, string> = { added: 'Added', edited: 'Edited', photos: 'Photos', visibility: 'Shown or hidden', removed: 'Removed', imported: 'Imported', orders: 'Orders', refused: 'Refused' };

/** Reads both halves of the page together. A failed half is reported in its place, so the other stays usable. */
export async function ActivityInsights({ view }: { view: View }) {
  const failed = (error: unknown) => { if (error instanceof AdminError) return error; throw error; };
  const productArea = !view.area || view.area === 'products';
  const [summary, entries, products] = await Promise.all([
    adminReadIfServed('activity/summary', activityParams(view)).then(value => value as ActivitySummary | undefined).catch(failed),
    adminReadIfServed('activity/entries', activityParams(view, true)).then(value => value as ActivityEntries | undefined).catch(failed),
    productArea ? adminReadIfServed('activity/products', productParams(view)).then(value => value as ActivityProducts | undefined).catch(failed) : undefined,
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
    {products instanceof AdminError ? <Callout role="alert" tone="danger"><p>The product list could not be loaded. No activity was lost.</p><ReloadReport /></Callout> : products ? <Products view={view} products={products} staff={good?.staff ?? []} /> : null}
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
  const other = otherChanges(totals), live = totals.live, idle = view.actor || view.area ? [] : summary.staff.filter(person => !summary.people.some(row => row.id === person.id && (row.counts.changes || row.counts.live || row.counts.added)));
  const range = oneDay ? longDay(view.from) : `${longDay(view.from)} to ${longDay(view.to)}`, who = view.actor ? summary.staff.find(person => person.id === view.actor)?.name ?? 'Chosen person' : 'All staff';
  const download = summary.people.length ? <DownloadCsv csv={activityCsv(summary)} name={`staff-activity-${view.from}-to-${view.to}.csv`} /> : undefined;
  return <>
    <div className="mb-3 text-[13px] text-mute" role="status"><strong className="font-semibold text-ink">{who}</strong> · {range}, UAE time{view.area ? ` · ${areaLabels[view.area]} only` : ''}</div>
    {(!since || since > view.to) && !days.length ? <Callout><p>{since ? `No records exist for this period. Recording started on ${longDay(since)}, so this does not mean that nobody worked.` : 'Nothing has been recorded yet. Changes made by staff will appear here.'}</p></Callout> : <>
    {since && since > view.from ? <Callout><p>{totals.live === undefined ? `Recording started on ${longDay(since)}, so this period is only counted from that day.`
      : `Edits, photos, orders and other work are only recorded from ${longDay(since)}. Products added and made live are known from before that too.`}</p></Callout> : null}
    {live === undefined && (!view.area || view.area === 'products') ? <Callout tone="warning"><p>The number of products made live is not available right now. Products added are counted from the activity log instead.</p><ReloadReport /></Callout> : null}
    {totals.liveUnknown || totals.addedUnknown ? <Callout><p>{[totals.liveUnknown ? `${times(totals.liveUnknown, 'product')} went live` : null, totals.addedUnknown ? `${times(totals.addedUnknown, 'product')} ${totals.addedUnknown === 1 ? 'was' : 'were'} added` : null].filter(Boolean).join(' and ')} without a record of who did it. They are not in the numbers below.</p></Callout> : null}
    <ul className="m-0 mb-4 grid list-none grid-cols-2 gap-3 p-0 sm:gap-4 xl:grid-cols-4 max-sm:[&_a]:px-4">
      {live === undefined ? null : <StatTile href={activityHref(view, { show: 'live' }, '#products')} label="Products made live" count={live} meta={[totals.liveNow !== live ? `${number(totals.liveNow ?? 0)} still live` : null, totals.liveImported ? `${number(totals.liveImported)} from import files` : null].filter(Boolean).join(', ') || 'On sale for the first time'} />}
      <StatTile href={live === undefined ? activityHref(view, { kind: 'added' }, '#changes') : activityHref(view, { show: 'added' }, '#products')} label="Products added" count={totals.added} meta={totals.waiting ? `${number(totals.waiting)} not live yet` : totals.imported ? `Plus ${number(totals.imported)} from import files` : 'New products entered one by one'} />
      <StatTile href={activityHref(view, { kind: 'photos' }, '#changes')} label="Photos added" count={totals.photos} meta="Different products" />
      <StatTile href={activityHref(view, { kind: 'edited' }, '#changes')} label="Products edited" count={totals.edited} meta={`Different products, saved ${times(totals.editSaves, 'time')}`} />
    </ul>
    <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-surface p-5 text-[13px] shadow-card md:grid-cols-3 xl:grid-cols-6">
      {([...(live === undefined ? [] : [['Not live yet', number(totals.waiting ?? 0), 'added, still a draft'], ['Put back on sale', number(totals.liveAgain ?? 0), 'live before, not counted again']]), ['Products removed', number(totals.removed), 'archived'],
        ['Orders handled', number(totals.orders), times(totals.orderSteps, 'step')], ['Other work', number(other.total), other.detail || 'categories, banners, settings'],
        ['Refused attempts', number(totals.refused), `${times(totals.signIns, 'sign-in')} recorded`]] as [string, string, string][]).map(([label, value, note]) => <div key={label} className="min-w-0">
        <dt className="text-mute">{label}</dt><dd className="m-0 text-lg font-semibold tabular-nums text-ink">{value}</dd><dd className="m-0 text-xs text-mute">{note}</dd></div>)}
    </dl>
    {!oneDay && days.length > 1 && (totals.changes || live || totals.added) ? <Card title="Work per day"><ActivityChart points={days.map(day => ({ label: longDay(day.day).split(' ').slice(1, 3).join(' '), full: longDay(day.day), live: day.counts.live ?? null, added: day.counts.added, edited: day.counts.edited, changes: day.counts.changes }))} /></Card> : null}
    <Card flush title="By staff member" description={oneDay ? 'What each person did on this day. Select a number to see the changes behind it.' : 'Totals for the whole period. A product edited on several days is counted once here.'}
      aside={oneDay ? download : undefined}>
      {summary.people.length ? <CountTable live={live !== undefined} caption={`Work by staff member, ${range}`} first="Staff member" last={oneDay ? 'Active' : 'Last active'}>
        <tbody className="max-lg:block">{summary.people.map(person => <CountRow key={person.id} counts={person.counts} open={{ actor: person.id }} view={view}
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
  const table = (rows: typeof worked, caption: string) => <CountTable live={worked.some(day => day.counts.live !== undefined)} caption={caption} first="Staff member" last="Active">{rows.map(day => <tbody key={day.day} className="border-t border-line max-lg:block">
    <tr className="bg-soft max-lg:block"><th scope="rowgroup" colSpan={11} className="px-5 py-2.5 text-left text-[13px] font-semibold max-lg:block">
      <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span>{longDay(day.day)}</span>
        <span className="font-normal text-mute">{day.counts.live === undefined ? null : <><strong className="font-semibold text-ink">{number(day.counts.live)} made live</strong> · </>}{day.counts.added} added · {day.counts.edited} edited · {times(day.counts.changes, 'change')} <Link prefetch={false} href={activityHref(view, { day: day.day })} className="ml-2 inline-flex items-center text-ink underline underline-offset-2 max-md:min-h-11">Open day<span className="sr-only"> {longDay(day.day)}</span></Link></span></span></th></tr>
    {day.people.map(person => <CountRow key={person.id} counts={person.counts} open={{ day: day.day, actor: person.id }} view={view} last={`${uaeTime(person.firstAt)} to ${uaeTime(person.lastAt)}`} lastLabel="Active">
      <Link prefetch={false} href={activityHref(view, { day: day.day, actor: person.id })} className="font-medium text-ink underline underline-offset-2">{person.name}</Link></CountRow>)}</tbody>)}</CountTable>;
  return <Card flush title="Day by day" description="Each person's work on each day, newest first. Days without any recorded work are left out." aside={download}>
    {table(first, 'Work per day and staff member')}
    {rest.length ? <details className="border-t border-line"><summary className="flex min-h-11 cursor-pointer items-center px-5 text-[13px] font-medium text-ink">Show {times(rest.length, 'earlier day')}</summary>{table(rest, 'Earlier days')}</details> : null}
  </Card>;
}

const columns = ['Made live', 'Added', 'Not live yet', 'Photos', 'Edited', 'Removed', 'Product saves', 'Orders', 'Other work'], liveColumns = ['Made live', 'Not live yet'];
function CountTable({ live, caption, first, last, children }: { live: boolean; caption: string; first: string; last: string; children: ReactNode }) {
  return <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ink" tabIndex={0} role="region" aria-label={caption}><table className="w-full border-collapse text-[13px] max-lg:block"><caption className="sr-only">{caption}</caption>
    <thead className="max-lg:hidden"><tr className="bg-soft text-xs text-mute"><th scope="col" className="px-5 py-3 text-left font-semibold">{first}</th>{columns.filter(label => live || !liveColumns.includes(label)).map(label => <th key={label} scope="col" className="break-normal px-2.5 py-3 text-right font-semibold [overflow-wrap:normal]">{label}</th>)}<th scope="col" className="px-5 py-3 text-right font-semibold">{last}</th></tr></thead>
    {children}</table></div>;
}
/** One person's counts: a table row, and below 1024px a card that names each number and leaves out the zeros. */
function CountRow({ counts, view, open, last, lastLabel, children }: { counts: ActivityCounts; view: View; open: { day?: string; actor: string }; last: ReactNode; lastLabel: string; children: ReactNode }) {
  const other = otherChanges(counts), changes = (kind: ActivityKind) => activityHref(view, { ...open, kind }, '#changes'), list = (show: ProductList) => activityHref(view, { ...open, show }, '#products');
  const live = counts.live ?? 0, gone = live - (counts.liveNow ?? live);
  const cells: [label: string, value: number, note: string | null, href: string | null][] = [
    ...(counts.live === undefined ? [] : [['Made live', live, [counts.liveImported ? `${number(counts.liveImported)} imported` : null, gone ? `${number(gone)} no longer live` : null].filter(Boolean).join(', ') || null, list('live')] as [string, number, string | null, string]]),
    ['Added', counts.added, counts.imported ? `+${number(counts.imported)} imported` : null, counts.live === undefined ? changes('added') : list('added')],
    ...(counts.waiting === undefined ? [] : [['Not live yet', counts.waiting, null, list('waiting')] as [string, number, null, string]]),
    ['Photos', counts.photos, null, changes('photos')], ['Edited', counts.edited, counts.editSaves ? `saved ${times(counts.editSaves, 'time')}` : null, changes('edited')], ['Removed', counts.removed, null, changes('removed')], ['Product saves', counts.productSaves, null, null],
    ['Orders', counts.orders, counts.orderSteps ? times(counts.orderSteps, 'step') : null, changes('orders')], ['Other work', other.total, other.detail || null, null]];
  // On a phone each number is a small tile, and the whole tile is the link.
  const cell = 'max-lg:relative max-lg:p-0 max-lg:text-left max-lg:before:block max-lg:before:text-xs max-lg:before:text-mute max-lg:before:content-[attr(data-label)]';
  return <tr className="border-t border-line align-top max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-3 max-lg:px-5 max-lg:py-4 sm:max-lg:grid-cols-4">
    <th scope="row" className="px-5 py-3 text-left font-normal max-lg:col-span-full max-lg:p-0 max-lg:text-sm">{children}</th>
    {cells.map(([label, value, note, href]) => <td key={label} data-label={label} className={cn('px-2.5 py-3 text-right tabular-nums max-lg:min-h-11', cell, !value && !note && 'max-lg:hidden')}>
      {value && href ? <Link href={href} prefetch={false} className="font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink max-lg:text-base max-lg:after:absolute max-lg:after:inset-0">{number(value)}<span className="sr-only"> {label.toLowerCase()}, show the details</span></Link> : <span className={cn(value ? 'text-ink' : 'text-faint', 'max-lg:text-base')}>{number(value)}</span>}
      {note ? <small className={cn('block text-[11px] leading-4 text-mute', label !== 'Other work' && label !== 'Made live' && 'whitespace-nowrap')}>{note}</small> : null}</td>)}
    <td data-label={lastLabel} className={cn('whitespace-nowrap px-5 py-3 text-right tabular-nums max-lg:col-span-full', cell)}>{last}</td></tr>;
}

function Notes({ totals }: { totals: ActivityCounts }) {
  const gaps = [totals.unlinkedAdds ? `${times(totals.unlinkedAdds, 'added product was', 'added products were')} logged without saying which product it was. They are counted, but their entries under Changes have no product link.` : null,
    totals.uncountedBulk ? `${times(totals.uncountedBulk, 'bulk change or import was', 'bulk changes or imports were')} recorded without the number of products, so those products are missing from edited, photos and imports. Added and made live are not affected.` : null].filter(Boolean);
  return <details className="group mb-4 rounded-xl bg-surface shadow-card" open={gaps.length > 0}><summary className="flex min-h-11 cursor-pointer items-center px-5 text-[13px] font-semibold text-ink">How these numbers are counted</summary>
    <ul className="m-0 grid gap-1.5 px-5 pb-5 pl-9 text-[13px] leading-5 text-mute">
      {gaps.map(text => <li key={text} className="text-warn">{text}</li>)}
      {totals.live === undefined ? null : <><li><strong className="font-semibold text-ink">Made live</strong> counts a product once, the first time it is ever on sale, for the person who put it live. Hiding it and showing it again never adds to the number.</li>
      <li>A product saved as a draft counts as added, and as made live on the day someone publishes it. If one person adds it and another publishes it, each gets their own count.</li>
      <li>A new product is on sale from the moment it is saved. If the person who added it hides it within 15 minutes, it is treated as a draft, not as made live.</li>
      <li>A product that was made live and later hidden or removed stays in the total. The number still live is shown beside it. Removing a product and entering it again counts as a new product.</li>
      <li>Products from import files are not “added”. They count as made live for the person who publishes them, and one bulk action can publish many, so their number is shown separately.</li></>}
      <li>Edited, photos and removed count different products. Saving one product five times is one edited product, saved five times. Adding a product is not an edit.</li>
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
const listText: Record<ProductList, { file: string; about: string; none: string; empty: string }> = {
  live: { file: 'made-live', about: 'Every product that went on sale for the first time in this period, newest first.', none: 'No products went live', empty: 'No product went on sale for the first time in this period.' },
  added: { file: 'added', about: 'Every product entered by hand in this period, newest first. Products from import files are not in this list.', none: 'No products added', empty: 'No product was entered by hand in this period.' },
  waiting: { file: 'not-live-yet', about: 'Products added in this period that nobody has put live.', none: 'Nothing is waiting', empty: 'Every product added in this period is live or was removed.' } };
const stateTone = { live: 'success', hidden: 'neutral', removed: 'danger' } as const;
function Products({ view, products, staff }: { view: View; products: ActivityProducts; staff: ActivitySummary['staff'] }) {
  const who = staff.find(person => person.id === view.actor)?.name, live = view.show === 'live', text = listText[view.show], name = `products-${text.file}-${view.from}-to-${view.to}.csv`;
  const step = (label: string, value: ActivityProducts['items'][number]['live']) => <div className="min-w-0 text-[13px]"><span className="text-mute">{label} </span>{value ? <><span className="text-ink">{value.by ?? 'not known'}</span>
    <time dateTime={value.at} className="block text-xs text-mute">{longDay(uaeDay(new Date(value.at)))}, {uaeTime(value.at)}</time></> : <span className="text-mute">{label === 'Added by' ? 'not known' : 'nobody yet'}</span>}</div>;
  return <div id="products" className="scroll-mt-24"><ScrollToList id="products" /><Card flush title={who ? `Products by ${who}` : 'Products'} description={text.about}
    aside={products.total ? <DownloadProducts query={String(productParams(view, 5000))} name={name} /> : undefined}>
    <div className="px-5"><FilterChips label="Product list" items={[{ label: `Made live (${number(products.live)})`, href: activityHref(view, { show: 'live' }, '#products'), active: live }, { label: `Added (${number(products.added)})`, href: activityHref(view, { show: 'added' }, '#products'), active: view.show === 'added' }, { label: `Not live yet (${number(products.waiting)})`, href: activityHref(view, { show: 'waiting' }, '#products'), active: view.show === 'waiting' }]} /></div>
    {products.items.length ? <ul className="m-0 list-none border-t border-line p-0">{products.items.map(item => <li key={item.id} className="grid gap-x-4 gap-y-2 border-b border-line px-5 py-3 last:border-0 max-md:grid-cols-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_5.5rem]">
      <div className="min-w-0 text-[13px] max-md:col-span-2">{item.state === 'removed' ? <span className="break-words text-ink-2">{item.name ?? 'Name not available'}</span> : <Link prefetch={false} href={editorHref(item.id)} className="break-words font-medium text-ink underline underline-offset-2">{item.name ?? 'Name not available'}</Link>}
        <span className="block text-xs text-mute">{item.code}{item.imported ? ' · from an import file' : ''}</span></div>
      {live ? step('Made live by', item.live) : step('Added by', item.added)}{live ? item.imported ? <div className="text-[13px] text-mute">Imported</div> : step('Added by', item.added) : step('Made live by', item.live)}
      <div className="md:text-right"><Badge tone={stateTone[item.state]}>{productStates[item.state]}</Badge></div></li>)}</ul>
      : <EmptyState icon={<ClipboardDocumentListIcon />} title={text.none}>{text.empty}</EmptyState>}
    {products.total > products.items.length ? <p className="m-0 flex flex-wrap items-center gap-3 border-t border-line p-4 text-[13px] text-mute">Showing the newest {number(products.items.length)} of {number(products.total)}.
      {view.more ? products.total > 5000 ? ' The download holds the newest 5,000. Choose a shorter period for the rest.' : ' The download holds all of them.' : <Link href={activityHref(view, { more: true }, '#products')} className={buttonVariants({ variant: 'outline' })}>Show more</Link>}</p> : null}
  </Card></div>;
}
function Entries({ view, entries, staff }: { view: View; entries: ActivityEntries; staff: ActivitySummary['staff'] }) {
  const groups = Map.groupBy(entries.items, entry => uaeDay(new Date(entry.at))), who = staff.find(person => person.id === view.actor)?.name;
  return <div id="changes" className="scroll-mt-24"><ScrollToList id="changes" /><Card flush title={who ? `Changes by ${who}` : 'Changes'} description="Every recorded change, newest first, in UAE time.">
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
