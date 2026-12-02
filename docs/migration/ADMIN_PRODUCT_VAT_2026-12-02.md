# Product VAT in the admin console (2 December 2026)

Staff could not see or change VAT in the admin console. This adds it to the product editor and the product list. No
database change, migration, setting or dependency.

## What is stored

| Item | Where | Notes |
|---|---|---|
| Whether VAT applies | `products.vat`, a boolean | The only VAT data on a product. A document without the field charges no VAT. A non-boolean value makes checkout refuse the product (`COMMERCE_UNAVAILABLE`). |
| Price | `products.price`, `products.salePrice` (decimal AED) | Under the current policy both already include VAT. |
| Rate and mode | `commerce_policies` `checkout`: `vatMode`, `vatRateBps` | `inclusive`, 500 (owner-approved 3 October 2026). |
| VAT amount, price before VAT | not stored on products | Worked out when needed. Orders keep their own snapshot (`taxRateBps`, `taxMinor`, `totals`). |

Checkout (`calculateQuote`) takes VAT once per order line from the amount charged (offer price if on sale, after coupons
and vouchers), rounding half up to a fils: `charged × 500 / 10500`. Wholesale orders use the same flag. The storefront
shows the saved price; the VAT line appears at checkout.

A public read of the live shop on 1 December confirmed the policy above. In the first 100 products of the public list,
`vat` was `true` on 82 and `false` on 18, always a boolean. The rest of the catalogue and hidden products were not read.

## Behaviour

**Product editor, Price & stock** (administrators):

- **VAT applies** is on when the saved flag is `true`.
- With VAT on: **Price before VAT**, **VAT amount** (read only) and **Price incl. VAT**. Typing either price updates the
  others. The saved value is always the price including VAT. The offer shows the VAT and price before VAT it contains.
- Turning VAT on or off never changes the price. The editor says what customers will still pay.
- The amount is not editable, because it is not stored: it follows from the price and the rate.
- A new product starts with VAT off, as before.
- The rate comes from the public commerce policy. If it cannot be read, the switch works and no amounts are shown.

**Product list** (administrators and staff): each price shows `incl. VAT 0.95` or `No VAT`, for the price charged now.
The selected-products CSV export adds `VAT` and `VAT amount` columns. Staff still cannot open the editor or save.

## Server rules

- `PUT /api/products/:id` now saves `vat` (it was accepted and ignored). It writes only a real change: omitting it keeps
  the stored value, and `false` on a product without the field adds nothing. The editor sends it only when the switch was
  changed. Only administrators can update products.
- Creation already accepted `vat`; the editor now sends it.
- The server validates the flag and prices and calculates all order VAT. The editor's figures come from
  `packages/contracts/src/vat.ts`, tested against `calculateQuote` for both VAT modes.
- Some prices (1 in 21 at 5%) have no whole-fils price before VAT that rounds back to them. A saved price is therefore
  never recalculated from its parts; it changes only when someone types a price.
- `GET /api/products/catalogue` returns `vat: { applies, amountMinor, included }` per row **only** with the header
  `x-catalog-vat: 1`, which the new website sends.

## Other writers of `vat`

| Writer | Behaviour |
|---|---|
| Reviewed catalogue import | `vatPercent` `5` sets `true`, `0` sets `false`; the price must equal source price plus VAT. Unchanged. |
| Recovery import | Requires a boolean. Unchanged. |
| Legacy batch CSV | `true` only for the exact text `TRUE`. Unchanged. |
| List quick edits, bulk go-live, type and subcategory, photos, enrichment, brand and media tools, search jobs | Do not write `vat`. |

## Also fixed in the same editor

After **Save**, the editor rebuilt its fields before the saved product had arrived, so it showed the earlier price, offer
and brand, and a second save put them back. The rebuild now waits for the refreshed product, and the form stays locked
until then. This existed before this change.

A product with a stored sale price while the offer was off opened with that offer filled in, so any save (including a VAT
change) switched the sale on. The editor now opens it as **No offer** and leaves the stored value alone. None of the 100
sampled live products stored a sale price.

## Products to check

The editor redesign of 23 October 2026 (`29a4e3b`) removed the earlier "VAT applicable" control. Products created in the
editor after that build went live were saved with VAT off, and VAT could not be changed on any product from the console.
Nothing is changed automatically. Staff can now see the `No VAT` rows in the list and correct them one by one.

## Release and rollback

Website and API may deploy in either order. A new website with the old API shows no VAT in the list, and the old API
ignores a VAT change on an existing product (the editor then shows the unchanged saved value). An old website never
receives the new list field. Rollback is reverting the commit; saved `vat` values stay valid for the earlier code.

## Not covered

- No VAT filter or bulk VAT change.
- Per-product rates or hand-entered VAT amounts would need a schema and checkout change.
- Found, not changed: the admin order page's "VAT (AED)" reads a `vatAmount` field that orders do not have; the product
  list stretches the page sideways at tablet width; importing the same source row again can replace edits made to a draft
  that has not been reviewed.
