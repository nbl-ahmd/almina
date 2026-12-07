'use client';

/** The browser's print dialog saves the receipt as a PDF ("Save as PDF"), so no PDF is generated on the server. */
export function PrintButton() {
  return <button type="button" className="vat-receipt__print" onClick={() => window.print()}>Download PDF / Print</button>;
}
