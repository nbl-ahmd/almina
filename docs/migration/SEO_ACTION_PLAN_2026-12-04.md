# SEO audit and action plan — 4 December 2026

Live audit of https://alminapharmacy.com/ (e-commerce and local pharmacy). Read-only. Follows the
[26 November plan](SEO_ACTION_PLAN_2026-11-26.md).

## Score: 68/100

| Category | Weight | Score |
|---|---|---|
| Technical SEO | 22% | 85 |
| Content quality and E-E-A-T | 23% | 50 |
| On-page SEO | 20% | 78 |
| Structured data | 10% | 74 |
| Performance (lab) | 10% | 72 |
| AI search readiness | 10% | 55 |
| Images | 5% | 48 |

Outside the weighting: local SEO 47, mobile above-the-fold 45, search experience 60.

**Do not read this as a fall from 75.** The 26 November audit used a different method and sample; this one scored content more
strictly. Several items from that plan are verified fixed live, and no regression was identified.

Evidence base: 316 sitemap URLs fetched (all static and category pages, 200 random products) plus targeted samples by specialist
passes. Nothing here is Search Console, CrUX, analytics or Merchant Center data: none is configured.

## Critical

None. Nothing found that blocks indexing.

## High

| Item | Evidence | Fix | How to verify |
|---|---|---|---|
| No legal entity, licence number, regulator or pharmacist-in-charge | /about, /contact, /terms, /privacy, home; no "licen" on /about | Publish on /about and footer; add to Organization schema | Text visible and in JSON-LD |
| Medicine pages lack warnings, dosage, contraindications, reviewer, date | PD0998, PD6692, PD4681, PD4993; PD6692 copy describes a different dosage form | Pharmacist-reviewed safety block, medicines first | Reviewer and date on page |
| Many products have no photo | 8 of 21 and 6 of 9 in random samples; no `image:loc` in product sitemaps | Upload, live and in-stock first; add sitemap image entries | Catalogue quality count |
| Thin or templated product descriptions; some wrong | About 17 of 21; PD6969 (nail colour) filed and described as skin care | Correct categories, rewrite by demand | Page text and `description` |
| Brand missing, GTIN and condition mostly absent | 21 sample: 8 no brand, 20 no GTIN, 20 no `itemCondition` | Backfill confirmed values | Catalogue quality; Rich Results Test |
| Branch details incomplete; no per-branch schema | /ras-al-khaimah: three of four branches show name and phone only | Verify branch directory in admin; one `Pharmacy` node each | Four complete cards; Rich Results Test |
| Delivery-area sheet covers landing pages on mobile, then a cookie banner | About 3 s after landing on home, category, product | Inline prompt or ask at add-to-cart; one prompt at a time | Fresh mobile visit shows no dialog |
| Category largest image loads lazily | Lab LCP 3.6 s; `ProductGrid` never passes `eager` | First cards eager, first high priority | Lab LCP and request start |

## Medium

| Item | Evidence | Fix | How to verify |
|---|---|---|---|
| Intermittent very slow or failed responses (cause unknown) | 3 timeouts at 40 s and 1 reset in 316; separate ~20 s first byte on four URLs; retries under 1.5 s. One location | Check Vercel and API logs; monitor from UAE | No requests over 5 s |
| Soft 404 | `/collections/nope` returns 200 (noindex) | Make unknown collections return 404 (suspect `loading.tsx` boundary) | curl returns 404 |
| Brand pages below the sitemap threshold are indexable | `/brands/acm`, `index, follow` | Apply the three-product threshold to robots meta | Meta on that page |
| Noindex category listed in sitemap | `/categories/sports-nutrition--6b0f046a0ee7092514e26e67` | Use one rule for both | URL absent or indexable |
| `/ras-al-khaimah` not linked from home, contact, about or footer | No `href` in home HTML | Link it | `href` present |
| Footer "Open the map" shows no map | `/map` redirects to `/contact#delivery` | Point to the Maps place or branch page | Link opens a map |
| A medicine-like product advertises 7-day returns | PD6630 Vicks VapoRub: `MerchantReturnFiniteReturnWindow` | Pharmacist reviews its product type | Schema and /returns agree |
| Shipping page duplicates emirates and contradicts free-delivery wording | "Sharjah" and "Sharjah Emirate", etc.; RAK AED 0 yet "Free delivery: Not available" | Clean delivery policy | One row per emirate |
| Policies describe prescription dispensing the site does not offer | /returns, /shipping, /terms | Align copy (owner/legal) | Review |
| Home TBT high; JavaScript about 350–370 KB | Lab TBT 578 ms; Merchant widget is the largest script seen | Load widget later; bundle analysis | Lab TBT |
| Product titles use abbreviated stock names | "Panadol Adv 24 count Tablets" vs H1 "Panadol Advance 24 Tablets" | Use the display name | Title matches H1 |
| Mobile hero uses desktop art; alt text is "test" | Home | Rename banner, upload mobile art | DOM and screenshot |

## Low

- No `<lastmod>` in sitemaps (open since 26 November).
- Bare `?` links on 40 of 47 category pages (open).
- 15 of 47 category and 8 of 200 product titles over 60 characters; homepage title repeats the brand.
- 29 of 48 sitemap categories not linked from `/categories` or home.
- `/llms.txt` returns 404. Optional; Google Search ignores it.
- Sale price not shown as `priceSpecification` or feed `sale_price`.
- Manrope served as TTF; no Cloudinary preconnect.
- `http://www` redirects in two hops; HSTS lacks `includeSubDomains`.
- `SEO_MERCHANT_2026-10-25.md` says to submit www URLs; use the apex.

## Owner or pharmacist to confirm (not asserted as defects)

- Strong-strength NSAIDs (for example Brufen Retard 800 mg) are on sale online: confirm each is correctly classed OTC.
- The Al Dhait branch phone resolves on Google to "Better care pharmacy". Confirm the trade name.
- No Google listing was found by phone for the Jazeera or Al Nakheel branches.
- Google listing seen publicly: 4.9 from 62 reviews.

## 26 November items, checked live

| Item | Status |
|---|---|
| Brand sitemap listed 8 brands | fixed (52) |
| Junk "l" category; empty pages in sitemap | fixed, except the noindex category above |
| SearchAction to blocked /search | fixed |
| Second H1 from loading fallback | fixed (one H1 on crawled pages) |
| Empty health guides | partial: noindex and out of sitemap, still linked from home |
| Photos, brand, GTIN | open |
| E-E-A-T, branch schema, category intros, delivery sheet, Arabic URLs, lastmod | open |
| Manufacturer in Product schema | not verified: no sampled product has a value |

## Order of work

1. Code, small: soft 404, brand robots threshold, category sitemap rule, branch and map links, eager category images, lastmod.
2. Owner facts: licence and pharmacist details, branch directory, product-type review. These unblock the trust and local fixes.
3. Mobile first-visit prompts.
4. Catalogue data: photos, brand, GTIN, descriptions.
5. Configure Search Console and CrUX, then re-audit.

**Leading indicators:** indexed pages and impressions in Search Console; catalogue completeness count; branch profile actions.

## Not checked

- Rankings, indexing status, field Core Web Vitals, traffic, Merchant Center, Rich Results Test.
- Backlinks: the domain is absent from the Common Crawl host graph, which does not mean it has none.
- Third-party citations beyond Google; Arabic pages; agent-readiness (Lighthouse Agentic Browsing) was not run.
- The product feeds under `/feeds/` return 404, consistent with their gating.
- A browser user agent got 200 from this machine, so the 29 November firewall challenge was not observed. Check the rule.

## Code fixes — branch `claude/seo-audit-fixes` (not merged or deployed)

| Item | Change |
|---|---|
| Soft 404 for unknown collections | Removed the collection `loading.tsx` boundary |
| Thin brand pages indexable | Generated English brand pages below the sitemap threshold are `noindex`; staff-written pages and failed catalogue reads are unchanged |
| Noindex category in sitemap | The category sitemap uses the page's own empty-category check |
| No `lastmod` | Products and categories report a stored `updatedAt`; none is invented. Opt-in API parameter, so web and API can deploy in either order. Static pages have none |
| Branch page and map links | Footer links to `/ras-al-khaimah`; "Open the map" opens the Google Maps place. `/map` is unchanged |
| Lazy first images in listings | First two cards load eagerly, the first with high priority |

Verified locally: typecheck, lint, 395 unit tests, sitemap database test, production build, SEO and storefront smokes,
290 browser tests, and a one-off browser check of the footer, image loading and collection 404. The brand `noindex` and
the empty-category sitemap exclusion were not exercised in a running app: check both URLs after deploy.
`updatedAt` also changes on stock edits; confirm the dates in the live sitemap look plausible.

## Second round — branch `claude/seo-schema-local` (5 December, not merged or deployed)

| Item | Change |
|---|---|
| Organization schema | Adds the map link. Licence and street address are added only once the pharmacy profile is verified in admin |
| Branch schema | One `Pharmacy` node on `/ras-al-khaimah` per verified branch with an address; none from the hard-coded fallback cards; no hours or rating |
| Sale price | `StrikethroughPrice` specification when the page shows a struck-through price |
| Bare `?` links | "Clear filters" and filter chips link the listing's own path |
| Home title | No longer repeats the pharmacy name |

Still needs staff or owner input: verified pharmacy profile and branch directory; official social profile URLs; the titles in
`SEO_TITLE_MISMATCHES_2026-12-05.csv` (product form, SEO title); photos, brand, GTIN and descriptions; medicine safety copy;
shipping delivery rows; Vicks VapoRub product type. The mobile first-visit sheet, Arabic URLs and HSTS `includeSubDomains`
need a decision. Keyword and competitor notes: `SEO_KEYWORDS_COMPETITORS_2026-12-05.md`.

The production feed `sale_price`, `/llms.txt`, long titles, category linking, font and preconnect work were not changed.
