# A product listed in several categories (3 December 2026)

Branch `claude/multi-category`, not deployed. Extends [CATEGORY_HIERARCHY_2026-12-01.md](CATEGORY_HIERARCHY_2026-12-01.md).

## Design

A product keeps one **main place**: `product.category` (its section, required) and `product.subcategory` (optional).
It may also be listed in **extra places**: `product.placements`, a list of at most 10 entries `{ category, subcategory? }`,
each a section and, optionally, one of that section's subcategories. The places may be in other sections and other main
categories.

| | Main place | Extra places |
|---|---|---|
| Stored in | `category`, `subcategory` | `placements` (optional, absent on every older product) |
| Product address, breadcrumbs, structured data | yes | no |
| Coupons, wholesale assignments, analytics `product_category`, related products, variants, merchant feed, imports | yes | no |
| Listed on its section, subcategory and main category pages, in the menu, browse cards and search filters | yes | yes |

Extra places never change prices, stock, addresses or visibility. No existing document is rewritten and there is no
backfill: a product without the field is listed in its main place only.

## Rules (enforced by the API)

- Each extra section must exist and not be archived; each subcategory must belong to the section next to it and not be
  archived. A mismatched pair, an unknown record, more than 10 places or an unknown field is refused (`400`) and nothing is
  written. A hidden section is allowed, so staff can prepare a place.
- Repeats and a place equal to the product's main place (the same section with no subcategory, or the same pair) are
  dropped, so sending a list again changes nothing.
- A place with a subcategory also lists the product on that section's page.
- Saving a product: leaving `placements` out keeps the stored list, `[]` clears it, a list equal to the stored one writes
  nothing. The product form sends it only when staff changed it. Moving the main section keeps the extras.
- Product creation accepts `placements` too. The form sends it as JSON text.
- Subcategories with a product in an extra place cannot be moved or archived (as for the main place). A section that is hidden or
  archived (through the category route, unchanged) simply stops listing the product; the placement stays on the
  record and is listed again when the section is shown. Nothing is deleted automatically.
- Hiding a section or subcategory hides its pages and menu entries only; the product stays on sale where it is still
  listed. A product whose **main** section is hidden is not on sale anywhere, as before.

## Reads

The three public filters (`category`, `subcategory`, `mainCategory`) mean "listed in", on product lists and on
`/api/v1/search`:

- section S: `category = S` or `placements.category = S`
- subcategory X: `subcategory = X` or `placements.subcategory = X`; with a section as well, the same pair in one entry
- main category M: the same, against M's visible sections

The website sends the same parameters as before, so no website change is needed for shoppers. Because a placement is part
of the product record, a product is returned once per page and counted once per section or subcategory (staff counts use a
set per product). The stocked/empty marking of sections and subcategories (menu, browse cards, sitemap, indexing of empty
pages) includes extra places. Product records carry `placements` (ids only) when a product has extras, so a card can name them; staff reads always
carry it (`[]` when none), which is also how the editor knows the API supports it.

## Admin

- Product editor: **Category** stays the main place. **Also listed in** shows each extra place as a removable chip and a
  **Choose categories** button. It opens a checklist: main categories expand to their sections and subcategories, staff
  tick any number of them across sections and main categories, a search box narrows the list, and the main place is shown
  ticked and locked. Nothing changes until **Done**, and the product is saved with the usual Save. Shown when creating,
  and when the API sent the list.
- Product list: the category and subcategory filters mean "listed in"; "Not in a subcategory" is about the main place.
  A row shows "+N more" (sent only when the website asks with the `x-catalog-places` header, optional in the contract).
- Bulk: select products, **Also list in**: add one place to, or remove one place from, up to 100 products
  (`POST /api/taxonomy/placements`, administrators, audited as "Bulk placement change"). The main place is never touched.
- Categories screen: counts include extra places.

## Release order and compatibility

1. API first or website first both work. A new website against an old API shows no "Also listed in" on existing products,
   no "+N more" and no bulk button; creating a product with extras sends the field and an old API would refuse it.
   An old website against a new API ignores everything new (the list field is opt-in by header).
2. Indexes (additive, **not applied**): `v1_product_placement_category` and `v1_product_placement_subcategory` on
   `products`. Listing works without them; without them a category page also scans the products collection. Compare
   `npm run db:indexes:plan` with the live indexes before `db:indexes:apply` (it creates every planned index, including
   expiry indexes that start deleting at once), or create only these two.
3. Staff add extra places in the editor or in bulk. Nothing happens until they do.

## Rollback

Deploy the previous API. The `placements` field stays on any product that has one and is ignored; products are then
listed in their main place only. Removing the field from products would be a separate, deliberate script.

## Verified (local, disposable data)

Database integration tests for validation, listing once per page, search filter, counts, empty marking, saves, bulk
changes and archive guards; unit tests for the contracts and the admin policy; a browser test that builds two main
categories, edits a product's extra places, adds one in bulk and checks seven public category pages in the shop. The
editor was checked on 360, 768 and 1280 pixel widths. Not verified: production volumes, Atlas Search ranking with the
filters (applied after retrieval, as for subcategories), Arabic by a native reader, any deployed environment. The admin
product list at 768 and 1024 pixels is wider than the screen with or without this change.

## Product card (follow-up, 3 December)

Under the photo and above the name, a product card shows one small tag per place the product is listed in, the main place
first, each the most precise visible level (subcategory, else section) in the shopper's language and linking to that
category page. The product's own category is tinted blue; extra places are a lighter violet. The row swipes sideways when the tags overflow and
fades at its end. Tags are 18px high with a 34px touch height, below the design system's 44px, to keep the card compact.
Hidden or archived places are left out, as are repeats. A website deployed before the API shows only the main place.

Offers: the former price is now struck through (the line is drawn on the element, because the browser's `line-through` did
not reach the amount inside it) and the price paid is shown in the savings green. A regular price on a card is deep blue (`--qc-price`) rather than ink, so
prices can be scanned apart from names. Prices themselves are unchanged.
