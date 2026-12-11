import type { VatReceipt } from '@almina/contracts';
import type { ReceiptResult } from '../../lib/server/receipts';
import { PrintButton } from './print-button';
import './vat-receipt.css';

const aed = (minor: number) => `AED ${(minor / 100).toFixed(2)}`;
const rate = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;
const date = (value: string | null) => value ? new Intl.DateTimeFormat('en-AE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }).format(new Date(value)) : '—';
const payment = { cash: 'Cash on delivery', card: 'Card on delivery', stripe: 'Paid online by card' } as const;

/** A receipt that restates the order under the issuing branch's VAT registration and cites the till bill.
 *  Every amount comes from the API, which copies it from the order: nothing is recalculated here. */
export function VatReceiptView({ receipt }: { receipt: VatReceipt }) {
  return <article className="vat-receipt" aria-labelledby="vat-receipt-title">
    <header className="vat-receipt__head">
      <div>
        <h1 id="vat-receipt-title">VAT receipt</h1>
        <p className="vat-receipt__muted">For order {receipt.orderId}. Tax invoice no. {receipt.taxInvoiceNumber}.</p>
      </div>
      <PrintButton />
    </header>
    <section className="vat-receipt__parties">
      <div>
        <h2>Seller</h2>
        <p><strong>{receipt.issuer.legalName}</strong><br />{receipt.issuer.address}<br />TRN {receipt.issuer.trn}</p>
      </div>
      <div>
        <h2>Customer</h2>
        <p>{receipt.customer.businessName ? <><strong>{receipt.customer.businessName}</strong><br /></> : null}{receipt.customer.name}{receipt.customer.address ? <><br />{receipt.customer.address}</> : null}{receipt.customer.trn ? <><br />TRN {receipt.customer.trn}</> : null}</p>
      </div>
      <dl>
        <div><dt>Order placed</dt><dd>{date(receipt.placedAt)}</dd></div>
        <div><dt>Date of supply</dt><dd>{date(receipt.dispatchedAt)}</dd></div>
        {receipt.paymentMethod ? <div><dt>Payment</dt><dd>{payment[receipt.paymentMethod]}</dd></div> : null}
      </dl>
    </section>
    <div className="vat-receipt__table-wrap">
      <table className="vat-receipt__table">
        <thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Excl. VAT</th><th scope="col">VAT rate</th><th scope="col">VAT</th><th scope="col">Total</th></tr></thead>
        <tbody>{receipt.lines.map((line, index) => <tr key={index}>
          <td data-label="Item">{line.name}</td><td data-label="Qty">{line.quantity}</td><td data-label="Excl. VAT">{aed(line.netMinor)}</td><td data-label="VAT rate">{rate(line.taxRateBps)}</td><td data-label="VAT">{aed(line.taxMinor)}</td><td data-label="Total">{aed(line.grossMinor)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <dl className="vat-receipt__totals">
      <div><dt>Total excluding VAT</dt><dd>{aed(receipt.netMinor)}</dd></div>
      <div><dt>VAT</dt><dd>{aed(receipt.taxMinor)}</dd></div>
      <div><dt>Delivery</dt><dd>{receipt.deliveryFeeMinor ? aed(receipt.deliveryFeeMinor) : 'Free'}</dd></div>
      <div className="vat-receipt__grand"><dt>Total paid ({receipt.currency})</dt><dd>{aed(receipt.totalMinor)}</dd></div>
    </dl>
    <p className="vat-receipt__muted vat-receipt__note">This receipt summarises tax invoice {receipt.taxInvoiceNumber}, issued by {receipt.issuer.legalName} when your order was dispatched. Item totals are shown as charged; discounts are already included in them.</p>
  </article>;
}

const messages: Record<Exclude<ReceiptResult['kind'], 'ok'>, { title: string; text: string }> = {
  'not-ready': { title: 'Your VAT receipt is not ready yet', text: 'It becomes available once your order is dispatched. Please check again later, or contact the pharmacy and quote your order number.' },
  'details-missing': { title: 'Your VAT receipt is being prepared', text: 'The pharmacy is finishing its VAT details. Please check again later, or contact the pharmacy and quote your order number.' },
  'sign-in': { title: 'Sign in to see this receipt', text: 'Sign in with the email address you used for this order.' },
  'not-found': { title: 'Receipt not found', text: 'This link is not valid, or the order belongs to a different account.' },
  unavailable: { title: 'Receipt temporarily unavailable', text: 'Please try again in a few minutes.' },
};
export function ReceiptMessage({ kind, children }: { kind: Exclude<ReceiptResult['kind'], 'ok'>; children?: React.ReactNode }) {
  return <section className="vat-receipt vat-receipt--message" role="status"><h1>{messages[kind].title}</h1><p>{messages[kind].text}</p>{children}</section>;
}
