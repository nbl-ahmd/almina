# Category page intro and description from catalogue facts (2026-12-08)

## Why

Keyword research (Google Ads Keyword Planner, UAE) matched about 80% of the shop's search demand to category pages. Search
Console shows the large category pages are indexed (Vitamins, Proteins, Sunscreen and Shampoo were crawled 2026-12-06/07)
but they got about 40 impressions in 90 days. Every subcategory page opened with the same sentence, "Explore products for
your health, care and daily routine.", and every meta description followed one template.

## What changed

- `lib/catalog/category-facts.ts` (pure, tested in `tests/category-facts.test.ts`):
  - `categoryFacts` writes the on-page intro from the products the first page already shows: the in-stock count, the
    three brands with the most in-stock products and the current price range (the shop's `displayPrice` sale rule).
    When the listing has another page it gives no exact count or price range, only "30+". Arabic pages get an
    Arabic sentence. Nothing in stock: no facts, and the old intro stays.
  - `categoryDescription` names up to three brands in the meta description, never prices (a stored search snippet must
    not show an out-of-date AED figure), and keeps to 155 characters.
- `CatalogList` shows the facts on a plain category listing only: page 1, no search, filter or sort. All three levels
  (main category, section, subcategory) and the cached twin use it. No new catalogue reads: the intro uses the listing's
  own read, and the description uses the read that already decided `noindex` for empty categories
  (`categoryFirstPage`, which `categoryHasNoProducts` now wraps).
- Staff copy in the Category SEO dialog still wins: its title, description, heading and body replace these defaults.
- Titles are unchanged ("X Products in Ras Al Khaimah").

## Found while doing this: products are not placed in their subcategories

The pages with the most demand list almost nothing. Sunscreen listed 1 product while search found 15 SPF products;
Shampoo 2 of 16; Face Moisturisers 1 of 22; Face Wash 2 of 20. Most products sit only in their section. No wording
change fixes a page that shows one product. Staff can add each product to its subcategory, or as an extra place
(up to 10 per product), in the admin product editor. An unreviewed list of name-matched suggestions, for staff to check, was produced outside the repository
from the public site (no database access).

## Rollback

Revert the commit. No data or schema change.
