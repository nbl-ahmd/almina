import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReceiptMessage, VatReceiptView } from '../../../../components/receipt/vat-receipt';
import { guestReceipt } from '../../../../lib/server/receipts';

// The link in the order email is the only key: keep it out of search engines and out of referrers.
export const metadata: Metadata = { title: 'VAT receipt', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function GuestReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  const result = await guestReceipt(token);
  if (result.kind === 'ok') return <VatReceiptView receipt={result.receipt} />;
  return <ReceiptMessage kind={result.kind === 'sign-in' ? 'not-found' : result.kind} />;
}
