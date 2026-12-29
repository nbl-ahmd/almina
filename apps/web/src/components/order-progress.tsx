import type { ReactNode } from 'react';

/** How close the basket is to a goal: the minimum order (coral) or free delivery (green). One sentence and a bar that fills.
 *  A native <progress>, because the site's security policy allows no inline styles. */
export function OrderProgress({ tone, value, max, label, icon, children }: { tone: 'minimum' | 'delivery'; value: number; max: number; label: string; icon: ReactNode; children: ReactNode }) {
  return <div className="order-progress" data-tone={tone} data-done={value >= max || undefined}>
    {icon}
    <p role="status">{children}</p>
    <progress value={Math.max(0, Math.min(value, max))} max={max} aria-label={label} />
  </div>;
}
