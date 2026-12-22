import type { VatReceipt } from '@almina/contracts';
import Image from 'next/image';
import type { ReceiptResult } from '../../lib/server/receipts';
import { PrintButton } from './print-button';
import './vat-receipt.css';

const amount = (minor: number) => (minor / 100).toFixed(2);
const aed = (minor: number) => `AED ${amount(minor)}`;
const rate = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;
const date = (value: string | null) => value ? new Intl.DateTimeFormat('en-AE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }).format(new Date(value)) : '—';
const payment = { cash: 'Cash on delivery', card: 'Card on delivery', stripe: 'Paid online by card' } as const;

/** Every amount comes from the API, which copies it from the order: nothing is recalculated here.
 *  The field list follows Article 59(1) of the VAT Executive Regulation (docs/migration/TAX_INVOICE_2026-12-22.md). */
export function VatReceiptView({ receipt }: { receipt: VatReceipt }) {
  const priced = receipt.lines.every(line => line.unitPriceMinor !== undefined && line.discountMinor !== undefined);
  const unit = `Unit price (${receipt.vatMode === 'inclusive' ? 'incl.' : 'excl.'} VAT)`;
  return <article className="vat-receipt" aria-labelledby="vat-receipt-title">
    <div className="vat-receipt__toolbar"><PrintButton /></div>
    <header className="vat-receipt__head">
      {/* Eager so it is already there when the page is printed. */}
      <Image className="vat-receipt__logo" src="/logo.png" alt="Al Mina Pharmacy" width={2789} height={910} sizes="180px" loading="eager" />
      <h1 id="vat-receipt-title"><span className="vat-receipt__ar" lang="ar" dir="rtl">فاتورة ضريبية</span><span>Tax Invoice</span></h1>
    </header>
    <dl className="vat-receipt__meta">
      <div><dt>Invoice no.</dt><dd>{receipt.taxInvoiceNumber}</dd></div>
      <div><dt>Date of issue</dt><dd>{receipt.dispatchedAt ? date(receipt.dispatchedAt) : 'As on the branch bill'}</dd></div>
      <div><dt>Date of supply</dt><dd>{receipt.suppliedAt ?? receipt.dispatchedAt ? date(receipt.suppliedAt ?? receipt.dispatchedAt) : 'As on the branch bill'}</dd></div>
      <div><dt>Order no.</dt><dd>{receipt.orderId}</dd></div>
      {receipt.placedAt ? <div><dt>Order placed</dt><dd>{date(receipt.placedAt)}</dd></div> : null}
      {receipt.paymentMethod ? <div><dt>Payment</dt><dd>{payment[receipt.paymentMethod]}</dd></div> : null}
    </dl>
    <section className="vat-receipt__parties">
      <div>
        <h2>Sold by</h2>
        <p><strong>{receipt.issuer.legalName}</strong><br />{receipt.issuer.address}</p>
        <p className="vat-receipt__trn">TRN {receipt.issuer.trn}</p>
      </div>
      <div>
        <h2>Billed to</h2>
        <p>{receipt.customer.businessName ? <><strong>{receipt.customer.businessName}</strong><br />{receipt.customer.name}</> : <strong>{receipt.customer.name}</strong>}{receipt.customer.address ? <><br />{receipt.customer.address}</> : null}</p>
        {receipt.customer.trn ? <p className="vat-receipt__trn">TRN {receipt.customer.trn}</p> : null}
      </div>
    </section>
    <div className="vat-receipt__table-wrap">
      <table className="vat-receipt__table">
        <caption>All amounts in AED</caption>
        <thead><tr><th scope="col">Description</th><th scope="col">Qty</th>{priced ? <><th scope="col">{unit}</th><th scope="col">Discount</th></> : null}<th scope="col">Excl. VAT</th><th scope="col">VAT rate</th><th scope="col">VAT</th><th scope="col">Total</th></tr></thead>
        <tbody>
          {receipt.lines.map((line, index) => <tr key={index}>
            <td data-label="Description">{line.name}</td><td data-label="Qty">{line.quantity}</td>
            {priced ? <><td data-label={unit}>{amount(line.unitPriceMinor!)}</td><td data-label="Discount">{amount(line.discountMinor!)}</td></> : null}
            <td data-label="Excl. VAT">{amount(line.netMinor)}</td><td data-label="VAT rate">{rate(line.taxRateBps)}</td><td data-label="VAT">{amount(line.taxMinor)}</td><td data-label="Total">{amount(line.grossMinor)}</td>
          </tr>)}
          {receipt.deliveryFeeMinor ? <tr>
            <td data-label="Description">Delivery</td><td data-label="Qty">1</td>
            {priced ? <><td data-label={unit}>{amount(receipt.deliveryFeeMinor)}</td><td data-label="Discount">{amount(0)}</td></> : null}
            <td data-label="Excl. VAT">{amount(receipt.deliveryFeeMinor)}</td><td data-label="VAT rate">No VAT charged</td><td data-label="VAT">{amount(0)}</td><td data-label="Total">{amount(receipt.deliveryFeeMinor)}</td>
          </tr> : null}
        </tbody>
      </table>
    </div>
    <dl className="vat-receipt__totals">
      {receipt.discountMinor ? <div><dt>Discount included</dt><dd>{aed(receipt.discountMinor)}</dd></div> : null}
      <div><dt>Items excluding VAT</dt><dd>{aed(receipt.netMinor)}</dd></div>
      <div><dt>Delivery</dt><dd>{receipt.deliveryFeeMinor ? aed(receipt.deliveryFeeMinor) : 'Free'}</dd></div>
      <div><dt>VAT amount</dt><dd>{aed(receipt.taxMinor)}</dd></div>
      <div className="vat-receipt__grand"><dt>Total amount ({receipt.currency})</dt><dd>{aed(receipt.totalMinor)}</dd></div>
    </dl>
    <p className="vat-receipt__muted vat-receipt__note">Invoice {receipt.taxInvoiceNumber} is the number of the bill issued by {receipt.issuer.legalName} when your order was dispatched. Amounts are those charged for your order.</p>
  </article>;
}

const messages: Record<Exclude<ReceiptResult['kind'], 'ok'>, { title: string; text: string }> = {
  'not-ready': { title: 'Your tax invoice is not ready yet', text: 'It becomes available once your order is dispatched. Please check again later, or contact the pharmacy and quote your order number.' },
  'details-missing': { title: 'Your tax invoice is being prepared', text: 'The pharmacy is finishing its VAT details. Please check again later, or contact the pharmacy and quote your order number.' },
  'sign-in': { title: 'Sign in to see this invoice', text: 'Sign in with the email address you used for this order.' },
  'not-found': { title: 'Invoice not found', text: 'This link is not valid, or the order belongs to a different account.' },
  unavailable: { title: 'Invoice temporarily unavailable', text: 'Please try again in a few minutes.' },
};
export function ReceiptMessage({ kind, children }: { kind: Exclude<ReceiptResult['kind'], 'ok'>; children?: React.ReactNode }) {
  return <section className="vat-receipt vat-receipt--message" role="status"><h1>{messages[kind].title}</h1><p>{messages[kind].text}</p>{children}</section>;
}
