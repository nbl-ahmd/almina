# Category search copy, bulk move and unassigned products (6 December 2026)

Builds on `CATEGORY_HIERARCHY_2026-12-01.md`. Nothing here changes a price, a stock figure, an identifier or an address.

## What was already in place (not rebuilt)

Rename, reorder, change parent, hide, archive and pictures for all three levels, with confirmations and toasts, were
built with the hierarchy. Category addresses are `/categories/{name}--{id}`: the identifier is the identity, and the
category page already answers any other slug with a permanent redirect to the current name, keeping the query string
(`STOREFRONT_REDIRECTS_VERIFIED` must be set, as it is for other addresses). So **a rename needs no slug history**. This
change adds a regression test (`tests/category-seo.test.ts`) and a note in the rename dialog. Category pages have no
separate Arabic address (language follows the shopper's setting on the same URL), so there is no hreflang to publish.

## New

| Area | Change |
|---|---|
| Data | Optional `seo: { title, description, h1, body }` on `main_categories`, `categories` and `subcategories`. A record without it reads exactly as before. |
| API | `PUT /api/taxonomy/seo` (whole copy, empty removes, audited, bumps `updatedAt` for the sitemap). `POST /api/taxonomy/move` (any section/subcategory target, `dryRun` preview, one audit `batch`). `POST /api/taxonomy/move/undo`. `GET /api/taxonomy?counts=1` adds `unassignedCount` per section. All administrator-only. |
| Admin | Categories: **Search copy (SEO)** on every row (title, description, H1, page text, length counters, generated defaults as placeholders, search-result preview); **Products without a subcategory** link; per-section "N products without a subcategory". Products: **Move to** for ticked products with a "N of M will change" preview, a coupon/wholesale warning when sections change, and an **Undo** on the confirmation toast. |
| Shop | Staff title and description replace the generated ones field by field. H1 override (English only). Page text is rendered as React elements (paragraphs, `##` headings, `-` lists, links starting with `/`), never HTML. On a section it replaces the generic buying note and keeps the FAQ block that the FAQ markup describes. "More in …" crawlable links to the parent and neighbouring categories. `CollectionPage` markup now points at the pharmacy by `@id`. |

Empty fields keep today's output exactly (`{name} Products in Ras Al Khaimah`, the existing description and heading), so no
live ranking moves until staff write something.

## Rules

- Copy limits: title 70, description 170, heading 80, text 3,000 characters; no `<tag`, no links except `/path`.
- A move changes only `product.category` and `product.subcategory`. Price, sale price, stock, visibility, placements and
  identifiers are untouched. Moving to another section changes which coupons and wholesale rules reach the product; the preview says so.
- Undo restores a product only if it still sits where the move put it, so later edits are never overwritten; repeating it changes nothing.
- Everything runs in the existing taxonomy transaction and is recorded in `catalog_audit` (`Bulk move`, `Undo bulk move`, `Update search page copy`).

## Migration and rollback

No backfill and no index. Fields are optional and additive. Rollback: redeploy the previous API and website; older code
ignores `seo`. To clear copy, save the dialog with empty fields. To reverse a move, use the Undo on its toast within the
session, or restore from the `catalog_audit` rows that share a `batch` (`before` holds the previous section and subcategory).

## Search Console read (28 Nov–6 Dec, read-only)

Traffic is small and mostly branded: the home page, `/ras-al-khaimah`, `/about`, `/contact` and some product pages. "pharmacy in
ras al khaimah" and "pharmacy ras al khaimah" appear at positions 32–35, so local intent is the opportunity, not category
pages yet (`/categories` 97 impressions, hair care 12, fever 3). `http://alminapharmacy.com/` and `http://www.…` still collect
impressions. An old `https://www.alminapharmacy.com/sitemap.xml` submission shows 11 warnings. Both are owner actions in Search Console; nothing was submitted or removed.

## Not done / follow-ups

- Arabic search copy (title, description, text) is English only; Arabic pages keep the Arabic generated text.
- The "unassigned" list counts every product without a subcategory, including in sections that have none.
- Moves are limited to 100 products per request (the screen sends several).
