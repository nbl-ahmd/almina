# Arabic local pages (2026-12-07)

Branch `claude/arabic-local-pages`. Arabic versions of the ten Ras Al Khaimah pages from `LOCAL_SEO_2026-12-07.md`: the hub, four branch pages, four area pages and the hotels page.

## Addresses

| English | Arabic |
| --- | --- |
| `/ras-al-khaimah` | `/ar/ras-al-khaimah` |
| `/ras-al-khaimah/<slug>` | `/ar/ras-al-khaimah/<slug>` (same slugs) |
| `/ras-al-khaimah/hotels-and-resorts` | `/ar/ras-al-khaimah/hotels-and-resorts` |

- The pattern follows the existing Arabic growth pages (`/ar/shop/…`).
- Unknown Arabic slugs return 404 (`dynamicParams = false`).
- No existing address changed and no redirect was added.

## Behaviour

- **An `/ar/` address is always Arabic.** For any path starting with `/ar/`, the proxy sets this request's copy of the `almina_lang` cookie to `ar`. The page, the shell (`<html lang>`, `dir`, navigation, footer) and the cart bar all render in Arabic, whatever the visitor chose earlier. Search engines send no cookie, so before this change an `/ar/` page reached them with an English shell. Nothing is written back to the browser.
  - This also changes the existing `/ar/shop/…` growth pages: their shell now follows the address.
- **SEO tags:**
  - Each page has its own canonical.
  - Both languages carry hreflang `en-AE`, `ar-AE` and `x-default` (English).
  - Arabic pages use `og:locale ar_AE` and the title suffix "| صيدلية الميناء".
  - The Arabic addresses are indexable (`isPublicPath`) and are listed in the static sitemap.
- **Structured data:**
  - The English pages still define each branch's `Pharmacy` node.
  - Arabic pages declare a `WebPage`/`CollectionPage` with `inLanguage: ar-AE` and refer to those nodes by `@id`, so each branch is described once.
  - The Arabic pages also carry their own FAQ and breadcrumb data.
- **Language switcher:**
  - On a local page, the switcher moves to the twin address with a full page load and saves the choice in the cookie.
  - Every other page behaves as before (cookie plus refresh), because growth pages can have different slugs in each language.
  - The footer's "Branches" link points to the Arabic hub when the interface is Arabic.

## Content decisions

- **Brand name:** "صيدلية الميناء", the spelling used most in the codebase. The code also spells it المينة (9 times) and المينا (7 times). The owner should confirm one spelling for every channel.
- **Google listing names stay as listed:** Smart Pharmacy, Better Care Pharmacy and Prime Care Pharmacy are not translated, so name, address and phone keep matching Google. Only the main branch, whose listing is the pharmacy's own name, is shown in Arabic. The structured-data `name` is unchanged.
- **Street names are transliterations and need checking:** شارع الشيخ راشد بن سعيد آل مكتوم and شارع الحدلبة (Al Hudlabah St).
- **Phone numbers** are wrapped in `<bdi dir="ltr">` so the digits keep their order inside right-to-left text.
- **Same facts in both languages.** The Arabic copy makes no new delivery or medical promises: confirm with the branch, totals at checkout. The hotel page keeps its no-affiliation line.
- **Staff-written text is shown in the language it was entered in:** delivery note, delivery areas, address, opening hours and category names.
- **Link-preview images:** Arabic pages reuse the English `/og/<key>` cards.
- **The main branch's FAQ** leaves out "Is X part of Al Mina Pharmacy?" in Arabic, because there the question names the pharmacy itself.

**Review needed:** the Arabic copy was written by Claude and has not been reviewed by a native speaker. As with `ARABIC_PHASE_FOUR_2026-10-20.md`, the pharmacy should approve it before it is treated as approved copy.

## Tests

- `tests/seo.test.ts` checks:
  - every branch and area has complete Arabic copy, with the same number of paragraphs, FAQs and served areas as the English;
  - every Arabic path is public and pairs with its English path in the switcher;
  - unknown Arabic slugs are not public;
  - Google listing names are kept;
  - each Arabic area page keeps the "totals at checkout" line.
- `tests/e2e/arabic-local-pages.spec.ts` checks:
  - with no cookie: Arabic `lang` and `dir`, the canonical, hreflang both ways, `og:locale` and the Arabic links;
  - with an English cookie, the Arabic address still renders in Arabic;
  - the switcher round-trip between the twins;
  - the phone `bdi`;
  - no duplicate `Pharmacy` node;
  - 404 for an unknown slug;
  - no horizontal overflow at 390 px and 1280 px.

## Rollback

Revert the commit. Nothing was stored, and no English address changed. Search engines drop the Arabic addresses as they start returning 404.
