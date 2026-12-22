# VAT receipts for online orders (2026-12-07)

> **2026-12-22:** the document is now titled "Tax Invoice" and carries the till bill number as its invoice
> number. See [TAX_INVOICE_2026-12-22.md](TAX_INVOICE_2026-12-22.md) for the requirements and deploy order
> (web first), which replace the wording, contents and deploy-order sections below.

## Decisions

| Question | Decision | Why |
| --- | --- | --- |
| What is the legal tax invoice? | **The branch till (POS) bill entered at dispatch.** The website issues a **VAT receipt** that cites it, not a second invoice. | Confirmed by the owner. Two tax invoices for one supply would double-report output VAT. |
| Whose VAT registration? | **Each branch has its own** legal name, address and TRN, set in Admin → Branches → *VAT details for receipts*. An optional default covers branches without their own. | Confirmed by the owner (separate TRN per branch). |
| Which branch issued it? | The branch of the **staff member who dispatched** the order. Otherwise the branch the order was routed to (`branchRouting` or `deliveryAssignment`). Otherwise the default. | The person who enters the bill number works at the till that printed it. |
| No details configured? | The receipt shows **"not ready yet"**. It never borrows another branch's TRN. | A wrong TRN on a tax document is worse than none. |
| Format | Web page, plus **Download PDF / Print** through the browser's print dialog. | No server PDF engine, nothing to store, and it works on phones. |
| When is it available? | Only when the order status is `dispatched` and it has a bill number. Never for pending, cancelled, refunded or unpaid card orders. | Before dispatch there is no till bill to cite. |

## Amounts (no recalculation)

Every amount is copied from the order's frozen `totals`:

- Line net = `lineTotalMinor − taxMinor`. This is correct in both VAT modes. In inclusive mode the VAT is inside the line total. In exclusive mode the stored line total is net plus VAT.
- Line gross = `lineTotalMinor`. Coupon and voucher discounts are already inside it.
- Delivery is shown as charged.
- The receipt is refused with `503` (and is not printed) unless the line VAT adds up to `totals.taxMinor`, and lines plus delivery add up to `totals.totalMinor`.

**Question for the accountant:** checkout charges **no VAT on the delivery fee** today. This change shows the fee exactly as charged and does not change pricing. If delivery should carry 5% VAT, that is a separate pricing change, with its own tests.

## Issuer snapshot

The issuer is frozen in `vat_receipts` (`_id` = the order `_id`; the existing `_id` index is enough) the **first time anyone opens the receipt**, not at dispatch. After that, editing a branch's details never changes it. An insert race is resolved by the duplicate-key error, so both readers see one snapshot.

**Limit:** before that first view, the issuer is worked out from the dispatcher's *current* branch and the VAT details *at that moment*. If, between dispatch and first view, a staff member is moved to another branch or a TRN is edited, the receipt uses the new values. Stamping the branch onto the dispatch history entry would close this gap. It changes the order transition, so it is left as a follow-up with its own tests.

## Access

| Reader | Route (API `/api/v1`) | Scope |
| --- | --- | --- |
| Signed-in shopper | `GET /customers/orders/:orderId/receipt` → page `/account/orders/OD…/receipt` | Own orders only (`customerOrderFilter`) |
| Guest | `GET /receipts/:token` → page `/receipt/:token` (linked from the order confirmation email) | HMAC-SHA256 token over the order id, keyed by `CUSTOMER_AUTH_SECRET` with a `vat-receipt:` prefix (domain separation), compared in constant time |
| Staff | `GET /admin/orders/:id/receipt` → page `/admin/receipts/:id`, linked from the order view | `branchOrderFilter`, the same scope as the order detail |
| Administrators | `GET`/`PUT /admin/tax-issuers` | Admin only. Revisioned (a stale save gets `409`). Branch ids must exist in order routing. TRN must be exactly 15 digits. |

All pages are `noindex`, rendered on the server, and never cached publicly. The guest page also sets `referrer: no-referrer`. Every read is limited to placed orders (`placedOnly`).

Rotating `CUSTOMER_AUTH_SECRET` invalidates guest links that were already emailed. Signed-in shoppers can still open their receipts from their account.

## Receipt contents

The receipt shows:

- seller legal name, address and TRN;
- the POS bill number as the tax invoice reference;
- order number, order date and date of supply (dispatch);
- customer name and address; for wholesale orders, the business name and TRN captured at order time;
- per line: quantity, amount excluding VAT, VAT rate, VAT and total;
- totals: excluding VAT, VAT, delivery, and total paid in AED.

These fields follow the usual UAE tax-invoice contents, but they have **not been checked** against the VAT Executive Regulation. The legal invoice is still the POS bill. Ask the accountant to confirm that the receipt wording is acceptable and that the POS bill itself carries every required field.

## Deploy order and setup

1. Deploy the **API first**. It adds the new routes and the `RECEIPT_NOT_READY` error code. Older webs ignore both.
2. Then deploy the **web**.
3. An administrator enters each branch's VAT details. Until then, receipts show "not ready".

Order confirmation emails sent after the API deploy include the guest receipt link. Earlier orders can be opened from the shopper's account.

## Rollback

Revert both deploys. `vat_receipts` and the `growth_settings` document `tax-issuers` are additive and can stay. No existing data was changed.

## Known limits

- A **partially refunded** dispatched order still shows the original receipt. The credit note comes from the POS.
- Orders that predate `schemaVersion: 2` have no receipt.
- The receipt text is in English (labels on the account link are translated).

## Tests

- `tests/vat-receipts-integration.test.ts`:
  - issuer validation, revision conflicts and unknown branches;
  - inclusive and exclusive amounts;
  - no borrowing of another branch's TRN, and the default issuer;
  - the dispatcher's branch takes precedence over the routed branch;
  - the issuer is frozen at first issue;
  - no receipt for pending, packed, cancelled or refunded orders, or orders without a bill;
  - totals that do not add up are refused;
  - wholesale buyer TRN;
  - shopper, branch-staff and unpaid-card scoping;
  - guest token tampering and key rotation;
  - a removed branch never blocks saving the other branches.
- `tests/commerce-integration.test.ts`:
  - a receipt read after a real dispatch through `commerce.transition`;
  - over HTTP: tax-issuer settings are admin-only (403 for a branch login, 401 signed out) and an admin save succeeds;
  - a branch login reads its own branch's receipt and gets 404 for another branch's.
- `tests/order-email-html.test.ts`: the receipt link (https only) in the HTML and text versions.
- `tests/e2e/vat-receipt.spec.ts`:
  - the rendered receipt, noindex and the print view;
  - the printed PDF is a single A4 page;
  - the "not ready", tampered and malformed link states.
