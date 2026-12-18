# Search traffic and conversion audit, 18 December 2026

Sources: Search Console (`sc-domain:alminapharmacy.com`), GA4 (`414471023`), PostHog, Merchant Center (`5884188879`). Window: the last 28 to 30 days.

## Findings

- **Volume is the problem, not conversion.** Search Console: 111 clicks, 12,781 impressions, 0.87% CTR, average position 11. Impressions grew about 16x since mid-November (about 80 to about 1,300 a day) while clicks stayed at 3 to 10 a day, because most queries sit at the bottom of page one or on page two.
- **Funnel (GA4 users):** 64 visited, 36 viewed a product, 12 added to cart, 5 began checkout, 2 reached payment, 1 purchased. Add-to-cart rate is healthy; the number of visitors is not.
- **Wrong intent at the top.** The two largest product impression sources were an ED supplement page and `/brands/viagra`, both near 0.3% CTR. The Vigormax title was "Nf Vigormax Plus 60 S" (an imported abbreviation that beat the generated title).
- **Almost no brand demand.** "al mina pharmacy" had 41 impressions at position 1.3.
- **`/guides/sunscreen-guide`** had 1,155 impressions, 0 clicks, position 8.8: the largest content opportunity.
- **Checkout events work.** Cash orders do fire `checkout_confirmed`; the cash attempts on 13 December reached the payment step and were not placed. Failures seen: `MINIMUM_ORDER` (10 Dec), `SERVICE_UNAVAILABLE` (5 Dec). Three people hit the sign-in gate.
- **Merchant Center:** no account issues; free listings 899 active, 39 disapproved (healthcare policy: birth control, prescription drugs, supplements, adult content); organic product impressions 7,250 with 32 clicks. 116 images are under 500x500 (becomes a requirement in 2027).
- **Internal traffic is still in both GA4 and PostHog.** One to two Windows/Chrome desktops (Abu Dhabi, Dubai, Sharjah) with 20 to 57 page views a day on 9 to 16 December, plus Chrome OS devices on 14 and 18 December. They were not marked with `?internal=1` (or are real heavy browsers). Every staff device and browser profile must open the shop once with `?internal=1`.

## Changed in code

- `apps/web/src/lib/seo-copy.ts`: an imported title that only abbreviates the product name no longer overrides the generated title. Tests in `tests/seo.test.ts`.
- `apps/web/src/components/customer-sign-in.tsx` and `lib/account/copy.ts`: on the sign-in page shown when a signed-out shopper starts checkout, "Continue as a guest" was a small text link and `checkout_guest_continued` never fired in 30 days while three people hit the gate. It is now a full-width outlined button, "Checkout as a guest, no account needed" (Arabic added). Presentation only; checkout logic is unchanged.
- `apps/web/src/lib/analytics/policy.ts`: `/guides/…` pages are now named in analytics instead of `/other`. Tests in `tests/analytics.test.ts`.
- Guides (`guides-site/`): sunscreen guide retitled and extended (skin types, men, deeper skin tones, four new questions); five new guides for queries the data supports: blood glucose meters, blood pressure monitors, cough syrup, mouth ulcers, condoms. Exported with `python3 guides-site/tools/build-blog.py --next`.

## Not done, on purpose

- Infant formula guides (Aptamil has several queries): UAE rules restrict promoting infant formula, so this needs an owner and legal decision first.
- ED and prescription product pages were not promoted.
- No checkout logic changed (no defect found; changes there need their own tests).
- Minimum order: the cart does not show the minimum before checkout and the error message has no amount (one shopper met `MINIMUM_ORDER`). Needs the shipping policy value passed to the cart and the error text; not done here.
- 404s: GA4 shows only single hits (`/brands/sas`, `/categories/face-serums`, a delisted Centrum product that is no longer linked from its category, and 14 events whose address analytics hides as `/other`). A correct 404 for a delisted product is kept; no redirects added.
- Local pages (`/ras-al-khaimah`, branches) and "pharmacy in Ras Al Khaimah" (position 21) need their own content and Google Business Profile work.
- Price in product descriptions: product search snippets do not show price; adding it needs a decision on how often the page cache refreshes.
- The stale `https://www.alminapharmacy.com/sitemap.xml` (last read April 2025, 11 warnings) still needs removing in Search Console; the connector blocks deletes.

## Next measurements

After deploy: request indexing for the five new guides, then compare Search Console clicks and CTR for `/guides/*` and the product pages in two to four weeks.

## Picomatch mitigation expiry extended

The picomatch mitigation (`scripts/tooling/picomatch-security.mjs`) expired on 17 December and failed every install in CI. On 18 December advisory GHSA-fc5q-39xc-vjpf was marked withdrawn on GitHub, no patched release exists (4.0.7 is the newest and listed as affected), and picomatch is reached only through build tooling. The expiry moves to 17 January 2027. Review again then: remove the mitigation if the advisory stays withdrawn.
