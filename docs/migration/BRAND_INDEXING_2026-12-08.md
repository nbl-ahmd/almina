# Brand page indexing and the brand filter (8 December 2026)

## What Search Console showed

The "Excluded by 'noindex' tag" report (328 URLs, exported 8 December) breaks down as follows:

| URLs | What | Verdict |
|---|---|---|
| 284 | `/search?…` result pages | Correct. `robots.txt` now disallows `/search`, so these old entries will age out. |
| 4 | account, cart, checkout, saved | Correct: private pages. |
| 1 | `/map` | Redirects to `/contact#delivery`. |
| 1 | `/health-guides` | No guides are published, so the hub is empty. It becomes indexable once guides exist. |
| 3 | Sports Nutrition, Condoms, Baby Milk & Nutrition categories | Already `index, follow` on the live site and in the sitemap. Google crawled them on 28 November and 3 December while they were noindex. Indexing was requested in Search Console on 8 December. |
| 1 | Foot Care category | Has no products, so noindex is right. Staff need to place products in it. |
| 34 | Generated brand pages | Each had 1–2 in-stock products, below the old threshold of 3. |

## Change 1: brand pages from two in-stock products

A generated brand page (no staff-written page) is indexable, and listed in the sitemap, once **two** in-stock products carry the
brand. The threshold was three. Two is where a brand page offers a choice that no single product page does. A one-product brand page
stays `noindex, follow`:

- It would compete with that product's own page, which is indexed and is the better result for the brand name.
- Its links are still followed, so internal linking is unchanged.

Staff-written brand pages remain indexable whatever their stock. As staff add products, a brand page becomes indexable and enters the
sitemap on its own. `sitemapBrands` and `isThinBrand` (`lib/catalog/merchandising.ts`) share the rule.

## Change 2: `/search?brand=X` listed the whole catalogue

`getProducts` sent the brand to the search API only together with a search term. A brand on its own went to the plain catalogue
listing, which has no brand filter, so `/search?brand=Vicks` showed every product. A brand on its own is now searched by its name and
narrowed to that brand. Covered by `tests/e2e/catalog-filters.spec.ts`; the test fails without the fix.

## Merchant Center (8 December)

- No account issues.
- Free listings: 463 active, 18 disapproved, 13 pending. These need staff action in Merchant Center or on the product records:
  - 3 images below 500×500, and 1 image with a promotional overlay;
  - 1 product missing a price;
  - Google's own healthcare classifications: birth control (9), prescription (3), misleading claims (1), illegal drugs (2).
- Free local listings: 66 products disapproved for missing local (in-store) inventory. Fixing this needs a local inventory feed
  for each branch, a separate project.

## Rollback

Revert the commit. Brand pages with two products go back to noindex. Brand-only filters list the whole catalogue again.
