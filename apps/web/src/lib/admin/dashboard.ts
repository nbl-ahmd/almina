import type { z } from 'zod';
import type { growthMetricsResponseSchema } from '@almina/contracts';

export type DashboardReport = z.infer<typeof growthMetricsResponseSchema>;
export function reportDays(value: unknown): 7 | 30 | 90 {
  return value === '7' ? 7 : value === '90' ? 90 : 30;
}
export function changePercent(current: number, previous: number): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}
export function minorMoney(value: number): string {
  return new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value / 100);
}
export function reportDate(value: string): string {
  return new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
export function dailyReportCsv(report: Pick<DashboardReport, 'daily'>): string {
  return ['Date (UTC),Orders,Gross order value (AED)', ...report.daily.map(day => `${day.date},${day.orders},${(day.revenueMinor / 100).toFixed(2)}`)].join('\r\n');
}

/** An order's total for staff lists. Older orders may hold the amount as text; anything unreadable shows a dash. */
export function orderTotal(value: unknown): string {
  const amount = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(amount) ? new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount) : '—';
}

export type StatusCounts = Record<'pending' | 'confirmed' | 'packed' | 'dispatched', number>;
/** Rejects a partial answer, so a screen shows "unavailable" rather than a wrong zero. */
export function readStatusCounts(value: unknown): StatusCounts {
  const source = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const read = (key: keyof StatusCounts) => { const count = source[key]; if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) throw new Error('Order counts unavailable'); return count; };
  return { pending: read('pending'), confirmed: read('confirmed'), packed: read('packed'), dispatched: read('dispatched') };
}
/** The API stops counting at 1,000. */
export const statusCount = (count: number): string => (count >= 1000 ? '1,000+' : String(count));
