/** Grey shapes in the place of the real rows, with the same words for screen readers. */
function Shape({ className }: { className: string }) { return <span className={`skeleton ${className}`} />; }

export function OrdersSkeleton({ label, rows = 2 }: { label: string; rows?: number }) {
  return <div className="purchase-skeleton"><p role="status" className="sr-only">{label}</p><div aria-hidden="true" className="order-list">{Array.from({ length: rows }, (_, row) => <div key={row} className="account-skeleton-card">
    <div className="flex justify-between"><Shape className="h-5 w-28" /><Shape className="h-4 w-24" /></div>
    <div className="flex items-center gap-3"><Shape className="size-16 rounded-xl" /><span className="grid flex-1 gap-2"><Shape className="h-4 w-2/5" /><Shape className="h-4 w-4/5" /><Shape className="h-4 w-1/4" /></span></div>
    <Shape className="h-12 w-full rounded-full" /></div>)}</div></div>;
}
export function AddressSkeleton({ label }: { label: string }) {
  return <div className="purchase-skeleton w-full"><p role="status" className="sr-only">{label}</p><div aria-hidden="true" className="grid gap-2"><Shape className="h-5 w-24" /><Shape className="h-4 w-4/5" /><Shape className="h-4 w-1/2" /></div></div>;
}
export function AccountSkeleton({ label }: { label: string }) {
  return <div className="account-column purchase-body"><div className="purchase-skeleton account-skeleton-card" aria-hidden="true"><div className="flex items-center gap-3"><Shape className="size-14 rounded-full" /><span className="grid flex-1 gap-2"><Shape className="h-5 w-1/2" /><Shape className="h-4 w-2/3" /></span></div></div><OrdersSkeleton label={label} /></div>;
}
