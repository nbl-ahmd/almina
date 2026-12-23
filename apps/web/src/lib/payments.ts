import type { Locale } from './i18n';

/** What the API's payment availability answer means for shoppers: live card payments only, never the provider's test mode. */
export function liveCardPayments(value: unknown): boolean {
  const data = value && typeof value === 'object' ? (value as { data?: unknown }).data : undefined;
  if (!data || typeof data !== 'object') return false;
  const { available, testMode } = data as { available?: unknown; testMode?: unknown };
  return available === true && testMode === false;
}
/** The line beside "Add to cart". Cards are named only when checkout really offers them. */
export function paymentLine(locale: Locale, card: boolean): string {
  if (locale === 'ar') return card ? 'ادفع نقداً عند الاستلام أو بالبطاقة' : 'ادفع نقداً عند الاستلام';
  return card ? 'Pay cash on delivery or by card' : 'Pay cash on delivery';
}
