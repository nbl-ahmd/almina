import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '../../../../../../components/app-link';
import { ReceiptMessage, VatReceiptView } from '../../../../../../components/receipt/vat-receipt';
import { customerReceipt } from '../../../../../../lib/server/receipts';

export const metadata: Metadata = { title: 'VAT receipt', robots: { index: false, follow: false } };
export default async function AccountReceiptPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!/^OD\d{1,12}$/.test(orderId)) notFound();
  const result = await customerReceipt(orderId);
  if (result.kind === 'ok') return <VatReceiptView receipt={result.receipt} />;
  return <ReceiptMessage kind={result.kind}>
    <p className="mt-4"><Link className="button text-sm" href={result.kind === 'sign-in' ? '/account' : '/account/orders/' + orderId}>{result.kind === 'sign-in' ? 'Sign in' : 'Back to your order'}</Link></p>
  </ReceiptMessage>;
}
