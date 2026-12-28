'use client';
/* eslint-disable @next/next/no-img-element -- thumbnails come from the catalogue CDN or the legacy media origin. */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { PhotoIcon } from '@heroicons/react/24/outline';
import type { PharmacyAvailabilityResult, PharmacyProduct } from '@almina/contracts';
import { adminRequest } from './controls';
import { useConfirm } from './confirm-dialog';
import { Badge } from './ui';
import { Switch } from './shadcn/switch';
import { DataTable } from './shadcn/data-table';
import { withRateLimitRetry } from '../../lib/admin/catalogue-client';

type Row = PharmacyProduct & { thumb: string | null };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });

function Availability({ product, ask }: { product: Row; ask: ReturnType<typeof useConfirm>['ask'] }) {
  const router = useRouter();
  const [pending, setPending] = useState<boolean | null>(null);
  const on = pending ?? product.available;
  async function change(next: boolean) {
    if (!next && !(await ask(`${product.name} will stop selling to every customer, at every pharmacy, until it is turned back on. Its stock number and price stay the same.`, { action: 'Turn off', danger: true }))) return;
    setPending(next);
    try {
      await withRateLimitRetry(() => adminRequest('products/pharmacy/availability', 'POST', { id: product.id, available: next }) as Promise<PharmacyAvailabilityResult>,
        seconds => toast.message(`Pausing ${seconds} seconds, then continuing.`));
      if (next && (product.stock ?? 0) <= 0) toast.warning(`${product.name} is turned on, but its stock is 0. Customers cannot buy it until an administrator updates the stock.`, { duration: 10000 });
      else toast.success(next ? `${product.name} is turned on` : `${product.name} is turned off`);
    } catch (error) {
      setPending(null);
      toast.error(error instanceof Error ? error.message : 'The product was not changed. Try again.', { duration: 8000 });
      // Someone else may have changed it: show its current state.
      router.refresh(); return;
    }
    router.refresh();
    // Keep the new position until the refreshed row arrives.
    setTimeout(() => setPending(null), 4000);
  }
  return (
    <span className="inline-grid justify-items-end gap-0.5 md:justify-items-start">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-ink-2">
        <Switch checked={on} disabled={pending !== null} onCheckedChange={next => void change(next)} aria-label={`${on ? 'Turn off' : 'Turn on'} ${product.name}`} />
        <span className="w-6 text-left">{on ? 'On' : 'Off'}</span>
      </label>
      {!on && product.turnedOff ? <span className="text-xs text-mute">by {product.turnedOff.by}, {when(product.turnedOff.at)}</span> : null}
    </span>
  );
}

function Stock({ value }: { value: number | null }) {
  if (value === null) return <span className="text-mute">Not recorded</span>;
  return value > 0 ? <span className="font-medium tabular-nums">{value.toLocaleString('en-AE')}</span> : <Badge tone="danger">Out of stock</Badge>;
}

export function PharmacyProductsTable({ products }: { products: Row[] }) {
  const { ask, dialog } = useConfirm();
  const columns: ColumnDef<Row, unknown>[] = [
    { id: 'product', accessorFn: row => row.name, header: 'Product', meta: { label: 'Product', primary: true },
      cell: ({ row: { original: item } }) => <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface">
          {item.thumb ? <img src={item.thumb} alt="" loading="lazy" className="size-full object-contain" /> : <PhotoIcon className="size-5 text-mute" aria-hidden="true" />}</span>
        <span className="grid min-w-0 gap-0.5 text-left"><span className="break-words font-medium text-ink">{item.name}</span>
          <span className="break-words text-xs text-mute">{[item.productId, item.brand, item.barcode].filter(Boolean).join(' · ')}</span></span></span> },
    { id: 'category', accessorFn: row => row.category, header: 'Category', meta: { label: 'Category' }, cell: ({ row }) => row.original.category || '—' },
    { id: 'stock', accessorFn: row => row.stock ?? -1, header: 'Stock', meta: { label: 'Stock', align: 'end' }, cell: ({ row }) => <Stock value={row.original.stock} /> },
    { id: 'status', accessorFn: row => (row.available ? 0 : 1), header: 'Status', meta: { label: 'Status' }, cell: ({ row }) => <Availability product={row.original} ask={ask} /> },
  ];
  return <>{dialog}<DataTable caption="Products and stock" data={products} columns={columns} getRowId={row => row.id} empty={{ title: 'No products match', description: 'Try another view, category or search term.' }} /></>;
}
