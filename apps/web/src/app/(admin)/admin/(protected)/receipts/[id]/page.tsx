import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireIdentity } from '../../../../../../lib/server/admin/gateway';
import { ReceiptMessage, VatReceiptView } from '../../../../../../components/receipt/vat-receipt';
import { staffReceipt } from '../../../../../../lib/server/receipts';

export const metadata: Metadata = { title: 'VAT receipt', robots: { index: false, follow: false } };
/** Staff see receipts only for orders in their own scope; the API applies the branch filter. */
export default async function StaffReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireIdentity();
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) notFound();
  const result = await staffReceipt(id.toLowerCase());
  if (result.kind === 'ok') return <VatReceiptView receipt={result.receipt} />;
  if (result.kind === 'details-missing') return <section className="vat-receipt vat-receipt--message" role="status"><h1>This VAT receipt cannot be issued yet</h1>
    <p>The order is dispatched, but no VAT details (legal name, address and TRN) are saved for the branch that dispatched it, and there is no default.</p>
    <p>An owner can add them under Branches, in the VAT details section. The receipt appears here and in the customer&apos;s email link as soon as they are saved.</p></section>;
  return <ReceiptMessage kind={result.kind === 'sign-in' ? 'not-found' : result.kind} />;
}
