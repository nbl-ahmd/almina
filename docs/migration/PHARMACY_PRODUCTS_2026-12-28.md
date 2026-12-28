# Products for pharmacy logins

A pharmacy (branch) login can open **Products**: search, filter by category, see stock, and turn a product off or back on.

## Decision

All pharmacies share one stock number (`products.stock`) and a product has one on-sale flag. The owner confirmed on 2026-12-28 that a
pharmacy's "off" applies to the **whole shop**: no customer can buy the product until it is turned back on. Order assignment is unchanged.

## Behaviour

| | |
|---|---|
| Listed | Products on sale, and products a pharmacy turned off. Never drafts, archived products or products an administrator hid. |
| Shown | Photo, name, product number, brand, barcode, category, stock, on/off, and which pharmacy turned it off and when. No price, VAT or content. |
| Off | Hides the product: it leaves the shop, search and product feeds, and checkout answers `PRODUCT_UNAVAILABLE`. Allowed whatever the stock number says, because the number can be wrong. |
| On | Only for a product a pharmacy turned off; any pharmacy may do it. Refused when it became prescription, archived, inactive, badly priced, or fails the imported-catalogue checks. |
| Unchanged | Stock, price and review stamps. Turning on a product with stock 0 does not make it sellable; the page says so. |
| Existing orders | Confirmed, packed, cancelled and restocked as usual. |

An administrator's decision wins: publishing, hiding or archiving a product removes the pharmacy's mark, so the pharmacy can no longer turn
it on. Hiding a product that a pharmacy already turned off does the same. "Ready to go live" leaves out products a pharmacy turned off, so
"Make all ready live" does not put them back, and neither do the "go live after adding a photo" options. Administrators see "Turned off by …" on the product list.

## The administrator's hide/publish switch

`PUT /api/products/live/:id {live}` sets the state the administrator chose. Before, the switch and the product editor called
`PUT /api/products/publish/:id`, which flips whatever the state is, so "hide" on an out-of-date list could put back on sale a product a
pharmacy had just turned off.

- Hide always ends hidden and publish always ends on sale, or is refused with a reason. Repeating a request changes and records nothing.
- Hide on a product a pharmacy already turned off takes it over ("Kept a product hidden"). It is not a hide or a publish in the counts.
- Hiding no longer depends on the price being valid. Publishing keeps the single switch's rules.
- Editor: an untouched switch follows the saved record. Saving other fields never changes on/off, and says when someone else changed it.
  A switch that was used is always sent. "Publish the next hidden ones too" leaves out products a pharmacy turned off.
- The bulk actions already sent a state. The flip address stays for an older website; no current page uses it for products.
- Showing and hiding a **category** still flips (`PUT /api/category/disable/:id`). Pharmacies cannot reach it; two administrators could collide.

Releases, either order:

| Website | API | Result |
|---|---|---|
| new | new | Fixed. |
| new | old | Fixed. The API answers 404, and the gateway sends `POST /products/visibility` for that one product, which also sets a state. Its publish rules are stricter, so an old product without a type is refused until the API is updated. |
| old | new | Works as before; the old weakness remains until the website is updated. |

An admin page left open from before the website release keeps the old switch: reload open admin pages after the release.

## Data

One additive field, `products.pharmacyOff: { branchId, actor, at }`, present only while a pharmacy keeps the product off. No migration, no
new index. Old products without `published`, `productType` or a full name work.

## Records

- `catalog_audit`: one row per change in the existing format (`before`/`after` with `disabled` and `published`), plus `branchId`. Staff pay
  counts read these rows: off and on again counts as "put back on sale", never as a new product, and never as the adder's draft.
- `staff_activity`: "Turned a product off" / "Turned a product back on", with the product and the pharmacy's name.
- A pharmacy login is shared, so the records name the pharmacy, not the person.

## Access

`GET /api/products/pharmacy/list` and `POST /api/products/pharmacy/availability`. Three checks: the retained route policy, the store-account
allowlist in `packages/contracts/src/staff-access.ts`, and the service, which reads the account again and requires an enabled
`accountType: 'branch'` login. Older staff accounts (`role: 'user'` without an account type) and administrators are refused.

## Release and rollback

The API and the website can go live in either order. A newer website on an older API shows "Products are being set up"; a newer API with an
older website changes nothing visible. The product list sends `pharmacyOff` only to a website that asks (`x-catalog-pharmacy`).

After a rollback, products that were off stay hidden, and an administrator puts them back from Products, Hidden. An older API does not remove
the mark, so a product that an administrator published and hid again **while the older API was running** could be turned on by a pharmacy
later. To list products still marked: `db.products.find({ pharmacyOff: { $exists: true } }, { product_id: 1, pharmacyOff: 1 })`.
