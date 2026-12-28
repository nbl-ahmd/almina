import { pharmacyViewLabels, pharmacyViews, type PharmacyListQuery, type PharmacyProductList } from '@almina/contracts';
import Link, { AdminSearchForm } from './link';
import { cn } from './cn';
import { Callout, PageHeader, Pager } from './ui';
import { buttonVariants, focusRing, inputClass, selectClass } from './shadcn/styles';
import { pharmacyHref } from '../../lib/admin/pharmacy-links';
import { PharmacyProductsTable } from './pharmacy-products-table';

const number = (value: number) => value.toLocaleString('en-AE');

/** Products for a pharmacy login: stock, and one switch. `list` is undefined while the API does not serve it yet. */
export function PharmacyProducts({ list, query, thumbs }: { list: PharmacyProductList | undefined; query: PharmacyListQuery; thumbs: Record<string, string | null> }) {
  const header = <PageHeader title="Products" description="Check stock, turn off a product that is out of stock, and turn it back on when it is available." />;
  if (!list) return <>{header}<Callout role="status"><p><strong>Products are being set up.</strong> Try again in a few minutes. Orders are not affected.</p></Callout></>;
  const filtered = Boolean(query.q || query.category || query.view !== 'all');
  return (
    <>
      {header}
      <Callout><p><strong>All pharmacies share one stock.</strong> Turning a product off stops its sale to every customer until a pharmacy or an administrator turns it back on.</p></Callout>
      <nav aria-label="Product views" className="mb-3 flex gap-1 overflow-x-auto border-b border-line">
        {pharmacyViews.map(view => {
          const active = query.view === view;
          return <Link key={view} href={pharmacyHref({ ...query, view, offset: 0 })} aria-current={active ? 'page' : undefined}
            className={cn('-mb-px inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium no-underline transition-colors', focusRing, active ? '!border-ink text-ink' : '!border-transparent text-mute hover:text-ink')}>
            {pharmacyViewLabels[view]} <span className="rounded-md bg-fill px-1.5 text-xs tabular-nums">{number(list.counts[view])}</span>
          </Link>;
        })}
      </nav>
      <AdminSearchForm role="search" action="/admin/products" className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-3">
        <label htmlFor="q" className="sr-only">Search products</label>
        <input id="q" name="q" type="search" key={query.q ?? ''} defaultValue={query.q ?? ''} maxLength={80} placeholder="Search name, PD number, brand or barcode" className={cn(inputClass, 'min-w-0 flex-1 basis-64')} />
        <div className="w-52 max-sm:w-full"><label htmlFor="category" className="sr-only">Category</label>
          <select id="category" name="category" key={query.category ?? ''} defaultValue={query.category ?? ''} className={selectClass}>
            <option value="">All categories</option>{list.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></div>
        {query.view !== 'all' ? <input type="hidden" name="view" value={query.view} /> : null}
        <button className={buttonVariants({ variant: 'dark' })}>Search</button>
        {filtered ? <Link className={buttonVariants({ variant: 'outline' })} href="/admin/products">Reset</Link> : null}
      </AdminSearchForm>
      <PharmacyProductsTable products={list.items.map(item => ({ ...item, thumb: thumbs[item.id] ?? null }))} />
      <Pager count={list.items.length} offset={list.offset} more={list.offset + list.items.length < list.total} hrefFor={offset => pharmacyHref({ ...query, offset })} />
      <p className="mt-4 text-[13px] text-mute">Drafts and products hidden by an administrator are not listed. To change a stock number or a price, ask an administrator.</p>
    </>
  );
}
