# Tax Invoice for online orders (2026-12-22)

The website document formerly titled "VAT receipt" is now titled **Tax Invoice / فاتورة ضريبية**.
It replaces the wording decision in [VAT_RECEIPTS_2026-12-07.md](VAT_RECEIPTS_2026-12-07.md); access, issuer
snapshot and availability rules there still apply.

## Owner decisions (2026-12-22)

1. **The page and the shop's printed bill are one invoice.** The page is the electronic copy of the bill
   printed at the branch, and takes the bill number the pharmacist enters when dispatching the order. It
   creates no sequence of its own. This matters because under Decree-Law Art. 65(4) whoever issues a tax
   invoice owes the tax on it.
2. **No VAT on the delivery charge.** VAT applies to the products only, as recorded on the order. The
   invoice shows delivery as "No VAT charged". No pricing or tax calculation changed.

Deployed on 2026-12-22 (PR 259).

## Sources

All read on 2026-12-22 from the Federal Tax Authority. The English texts are the government's unofficial
translations.

| Source | Used for |
| --- | --- |
| [Executive Regulation, Cabinet Decision 52 of 2017 as amended to Decision 100 of 2025](https://tax.gov.ae//Datafolder/Files/Legislation/Executive-Regulation-of-Federal-Decree-Law-No-08-of-2017-Publish-18-09-2025.pdf) | Art. 4 and 46 (composite supply), 27 (prices include tax), 28 (discounts), 59 (tax invoice), 60 (credit note), 61 (fils) |
| [Federal Decree-Law 8 of 2017, consolidated to Decree-Law 16 of 2024](https://tax.gov.ae//Datafolder/Files/Legislation/2025/Federal-Decree-Law-No-8-of-2017-and-amendments.pdf) | Art. 25 (date of supply), 38, 65, 67, 68, 78 |
| [VATP046, amendments by Decree-Laws 16 of 2024 and 16 of 2025](https://tax.gov.ae//Datafolder/Files/Guides/VAT/PublicClarifications/VATP046%20-%20Amendments%20to%20VAT%20Decree-Law%20-%2009%202026.pdf) | What changed from 1 January 2026 |
| [Tax Procedures Law, Decree-Law 28 of 2022 as amended](https://tax.gov.ae//Datafolder/Files/Pdf/2026/legislation/Federal%20Decree-Law%20No.%2028%20of%202022%20and%20its%20amendments%20-%20for%20publishing%2012%202026.pdf) | Art. 5 (language) |
| [Ministerial Decision 243 of 2025](https://tax.gov.ae/Datafolder/Files/Pdf/2026/e-invoicing/Ministerial-Decision-no.-243-of-2025-on-the-Electronic-Invoicing-System.pdf) and [244 of 2025](https://tax.gov.ae//Datafolder/Files/Legislation/2025/Ministerial%20Decision%20No.%20244%20of%202025%20on%20The%20Implementation%20of%20the%20Electronic%20Invoicing%20System.pdf) | E-invoicing scope and dates |

**Not verified:** any 2026 decision amending Ministerial Decision 243 or 244 (commercial summaries report
one that moves a service-provider appointment date; the Ministry of Finance site could not be read), and
the FTA e-commerce guide (VATGEC1) and clarification VATP040, which were not reached.

## What the rules say

- **Content.** Art. 59(1) lists the full tax invoice. A simplified one (Art. 59(2)) is allowed when the
  buyer is not registered, or is registered and the consideration is at most AED 10,000 (Art. 59(5)). The
  page always uses the full layout, which satisfies both.
- **Timing.** A full invoice is issued within 14 days of the date of supply (Decree-Law Art. 67); a
  simplified one on the date of supply. The date of supply is the earliest of transfer, payment or invoice
  issue, among others (Art. 25).
- **Rounding.** VAT may be rounded to the nearest fils (Art. 61). Checkout already stores whole fils.
- **Prices.** Advertised prices include VAT (Decree-Law Art. 38, Regulation Art. 27), with exceptions such
  as prices shown to registrants.
- **Electronic issue** is allowed if copies are stored securely and origin and content are guaranteed
  (Art. 59(8)).
- **Language.** No invoice language rule was found. Records submitted to the FTA are in Arabic, or another
  language with an Arabic translation on request (Tax Procedures Art. 5). The Arabic title is the owner's
  request; the rest of the document is in English.
- **E-invoicing.** Business-to-consumer transactions are outside the system until a further decision
  (MD 244 Art. 5(2)). Business-to-business ones are in: revenue of AED 50 million or more from 1 January
  2027 (provider appointed by 31 July 2026), below that from 1 July 2027 (provider by 31 March 2027), as
  published in MD 244 of 2025. Once a supplier is in the system, its B2B tax invoices must be electronic
  invoices (Decree-Law Art. 65(5)). **This page is not an e-invoice**, so wholesale orders will need one.

## Field mapping (Art. 59(1))

| Clause | Required | Source today | State |
| --- | --- | --- | --- |
| a | The words "Tax Invoice" | Page heading | Done |
| b | Seller name, address, TRN | `vat_receipts.issuer`, frozen from Admin → Branches → VAT details | Done; values are entered by an admin |
| c | Recipient name, address, TRN if registered | `order.customer`, `order.wholesale` | Done |
| d | Sequential or unique number | `order.billno` (till bill, 5–30 digits) | **Gap:** uniqueness is not enforced by the website |
| e | Date of issue | Time of the `dispatched` status entry | Done. **Gap:** an order with no dispatch time shows "As on the branch bill", not a date |
| f | Date of supply if different | `payment.paidAt` when paid online before dispatch, else dispatch | Done |
| g | Description | `totals.lines[].name` | Done |
| h | Unit price, quantity, rate, amount in AED | `unitPriceMinor`, `quantity`, `taxRateBps`, `lineTotalMinor`, `taxMinor` | Done; unit price is labelled incl. or excl. VAT by `vatMode` |
| i | Discount | `totals.lines[].discountMinor` (sale, coupon and voucher together) | Done |
| j | Gross amount in AED | `totals.totalMinor` | Done |
| k | Tax amount in AED | `totals.taxMinor` | Done; currency is always AED, so no exchange rate |
| l | Reverse charge statement | Not applicable to these sales | — |

Amounts are copied from the order (the supplied totals after any adjustment), never recalculated. The
existing check that lines, VAT and delivery add up still refuses to print a mismatch.

## Open items

1. **Delivery fee:** decided by the owner, above. For the record, this research read Art. 4(4)(a) as making a
   separately charged fee its own standard-rated supply; revisit if an accountant or the FTA says the same.
2. **Invoice number uniqueness** (clause d): the till must not repeat numbers per TRN.
3. **Credit notes** (Art. 60): an order changed or refunded *after* dispatch gets none from the website. An
   order cancelled or refunded no longer shows its invoice; the till's records remain the copy.
4. **Record keeping:** the legal copy is the branch's. The website recomputes the page from the order and
   the frozen issuer; it does not store a rendered copy. Do not delete orders or `vat_receipts`.
5. **Wholesale e-invoicing** from 2027, above.

## Deploy and rollback

Merging deploys the web and the API separately, in either order. The web rejects unknown fields, so the API
sends the new ones (`unitPriceMinor`, `discountMinor`, `suppliedAt`) only when the request carries
`x-invoice-version: 2`. An old web keeps receiving the old shape, and a new web with the old API shows the
invoice without the unit price and discount columns. Either side can be rolled back alone. No data changes;
routes, collection names, error codes and emailed links are unchanged.
