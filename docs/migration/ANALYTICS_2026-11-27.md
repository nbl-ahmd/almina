# Storefront analytics (PostHog) — 27 November 2026

Deployed 29 November 2026 ([pull request 134](https://github.com/nbl-ahmd/almina/pull/134)), switched off until 1 December 2026, when the owner asked for it to be switched on (production variable `POSTHOG_PROJECT_KEY`;
anonymous counting stays off). No database, API, checkout calculation or order change.

## What it is for

Seeing where shoppers come from, which general products draw interest, where the purchase funnel loses people, what refuses a
checkout, and how fast pages feel. Orders in MongoDB remain the authoritative record of sales; browser analytics undercounts
(blockers, privacy settings, closed tabs).

## Consent behaviour

| Visitor | `POSTHOG_COOKIELESS_ENABLED=false` | `=true` |
|---|---|---|
| Has not chosen | Nothing sent | Anonymous counts, nothing stored on the device |
| Declined | Nothing sent | Anonymous counts, nothing stored on the device |
| Allowed | Events with a random identifier in local storage | Same |
| Do Not Track or Global Privacy Control | Nothing sent, SDK not downloaded | Same |

- A first-visit popup (English and Arabic; reworded 1 December) offers equally weighted **Accept all** and **Reject
  optional**, with **Customize** showing Essential (always on) and an Analytics switch that starts off. It rests on the phone
  tab bar, is hidden on checkout and while the delivery sheet or another dialog is open, and steps aside for the phone
  purchase docks. **Cookie settings** in the footer changes the choice later.
- At the owner's request the popup and footer no longer name PostHog; the privacy page still names it, its EU storage and
  what it receives. The popup says analytics does not collect prescription or card details; the chosen payment method
  (not card data) is among the events, as the privacy page says.
- With anonymous counting on, visitors who have not answered are counted from their first page, before they may have read the bar.
- Withdrawing permission opts out, resets the SDK and removes its stored keys.
- The consent record moved to `almina.optional-usage.v2`: permission given before covered only first-party counts, so it is asked
  again. An earlier refusal is still honoured.
- Staff (`/admin`) and wholesale screens are never measured; their content security policy does not allow the provider.
- The privacy page gains a "Shop analytics" section only when a project key is configured.

**Owner decision to confirm:** the owner chose anonymous counting for visitors who have not allowed analytics, including those who
decline, subject to a legal check (UAE personal-data and health-data rules). It stays off until the variable is `true`. This is not
legal advice and no legal review has been recorded.

## Project settings (1 December 2026)

Time zone Asia/Dubai, currency AED, dashboard "Al Mina storefront" as default. Autocapture, session replay, heatmaps, surveys,
console and performance capture are off; client IP discard is on; cookieless mode is disabled.

## Location (checked 1 December 2026)

The EU project discards IP addresses, but its GeoIP step still adds country, city and coordinates to each event. The privacy page
says so. To stop storing location, disable the GeoIP transformation in PostHog and remove that sentence.

## What is sent

All filtering is in `apps/web/src/lib/analytics/policy.ts`, which drops any event or property it does not list.

| Event | Extra properties |
|---|---|
| `$pageview`, `$pageleave` | page type, language, scroll depth |
| `$web_vitals` | LCP, INP, CLS, FCP or TTFB value |
| `product_viewed` | general-sale and OTC products (exclusions below): ID, name, category, brand, price |
| `product_added_to_cart` | quantity, plus the same product fields for the same products |
| `cart_updated` | none |
| `checkout_reviewed` | payment method (GA4 `add_payment_info`) |
| `cart_viewed` | item count and value (cart page, once per visit) |
| `product_removed_from_cart` | quantity, plus product fields where the product is named |
| `customer_signed_in` | `email` or `google` |
| `product_saved` | none |
| `checkout_started` | item count; once per checkout page with a basket |
| `search_result_clicked` | position, plus product fields for named products |
| `checkout_confirmed` | order value, item count, payment method (test card payments excluded) |
| `checkout_failed` | refusal code |
| `search_performed` | search words, with permission only (filtered, below) |
| `search_matched` | none |
| `campaign_viewed`, `campaign_clicked` | published, non-health campaign slug |
| `contact_clicked` | `phone`, `whatsapp` or `email` |
| `client_error` | none; only where the footer usage controls are mounted |

Common to all: device and browser description, time zone, referring site (origin only), `utm_source`, `utm_medium`,
`utm_campaign`, `utm_content`.

**Owner decision, 6 December 2026 (not yet deployed):** the shop sells only OTC and cosmetic products and wants product
names and search words measured. This replaces the 1 December category list and the "medicines are never named" rule.
General-sale and OTC products are named. Still withheld: prescription and unclassified products; the Condoms, Sexual
Wellness, Feminine Care, Diaper (includes adult incontinence) and General (mixed, includes pregnancy tests) categories; and names or search words that mention pregnancy, fertility, conception, diabetes,
blood pressure, incontinence, sample containers, tests or intimate use (a word list in `policy.ts`, not a guarantee; Arabic
coverage is partial). Search words are also dropped when they contain `@` or seven or more digits, or exceed 80 characters.
Search words and OTC product details are sent only with permission, never in anonymous counting. Change `policy.ts`, the
consent wording and the privacy page together. This is now an exclusion list: a new or renamed category is named by
default. Whether UAE health-data law (Federal Law 2 of 2019, including its storage
location rule) covers this has **not** had legal review; PostHog (EU), Google and the shop's database are outside the UAE.

Never sent: details of withheld products; withheld search words; `utm_term` and other query strings; slugs (addresses
become page types such as `/products/:product`); names, phone numbers, emails, addresses; order numbers; screen text.
Autocapture, session recording, heatmaps, surveys, feature-flag requests and remote scripts are disabled.

Because addresses are reduced to page types, per-page SEO analysis comes from Search Console, not PostHog.

## Connection

The browser posts straight to `https://eu.i.posthog.com`; PostHog therefore receives the visitor's network address. A Next.js
rewrite proxy was not used because it forwards cookies, including shop sessions, and needs a site-wide trailing-slash change. If
blockers hide too much, set up PostHog's managed reverse proxy on a subdomain and set `POSTHOG_HOST` to it.

The SDK (`posthog-js` 1.453.2, slim build without external scripts, about 55 KB gzipped) is a separate chunk downloaded after the
page is idle, and only when something may be sent.

## Owner setup

1. Create a PostHog **EU Cloud** project.
2. In the project settings: enable **Cookieless tracking** (needed before anonymous counting; otherwise those events are discarded),
   enable **Discard client IP data**, and leave autocapture, session recording and heatmaps off.
3. In Vercel (web project), set `POSTHOG_PROJECT_KEY` to the **project** API key (`phc_…`, public by design; never a personal
   `phx_` key). After the legal check, set `POSTHOG_COOKIELESS_ENABLED=true`. Deploy.
4. Open the site, choose **Allow**, and confirm events arrive in PostHog's activity view. Repeat after **Decline**. If no bar
   appears after deploying, the key was not accepted: check that it starts with `phc_` and has no spaces or quotes.
5. Search Console: add a URL-prefix property for the site, copy the HTML-tag token into `GOOGLE_SITE_VERIFICATION`, deploy, verify,
   then submit `/sitemap.xml`. The code for this already existed.

A mistyped analytics variable switches analytics off; it does not stop the site.

## Volume and cost

PostHog bills per event above its free allowance. Each web vital is its own event (up to five per full page load), and anonymous
counting makes every visitor contribute. Watch the billing page in the first week and set a spending limit; web vitals are the first
thing to sample if volume is high.

## Dashboards to create first

- Funnel: `product_viewed` → `product_added_to_cart` → `checkout_reviewed` → `checkout_confirmed`, split by device and `utm_source`.
- Revenue: sum of `value_aed`, count and average per `checkout_confirmed`, by referring domain and campaign.
- Lost sales: `checkout_failed` by `error_code`.
- Products: views against cart additions by `product_name` (many views, few additions: price, photo or stock problem).
- Contact demand: `contact_clicked` by channel and page type.
- Speed: 75th percentile of each web vital by page type.

Name campaign links with lowercase `utm_source`, `utm_medium` and `utm_campaign`; never put a medicine or a person in them.

## Not included

- Google Analytics 4, Meta Pixel and Google Ads tags (not requested; health-related advertising rules apply).
- Server-side purchase events. They touch order creation and need regression tests.
- Storing campaign attribution on orders is a separate change: [order attribution](ORDER_ATTRIBUTION_2026-11-27.md). While it is
  switched on, the first-visit question carries one more sentence and earlier permission is asked again.
- Session recording and feature flags.

With the category hierarchy ([1 December 2026](CATEGORY_HIERARCHY_2026-12-01.md)), `product_category` is still the
section name. Main category and subcategory names are never sent, and category pages at every level report as
`/categories/:category`.

## Verification

Unit tests: `tests/analytics.test.ts`. Browser tests: `tests/e2e/analytics.spec.ts`, which intercepts the provider. Delivery to the
EU project was checked from a local copy on 1 December 2026; cookieless ingestion has **not** been verified.

## Rollback

Unset `POSTHOG_PROJECT_KEY` and redeploy: no SDK download, connection, banner or privacy section. The consent key stays at v2.

## Google Analytics 4 (added 5 December 2026, off until configured)

**Why GA4 had stopped:** the legacy storefront loaded `gtag.js` for `G-Z482GSGXYM` from `frontend/public/index.html`
(commit `ba8642b`). The Next.js storefront had no Google tag.

**Roles.** One set of `track()` calls and one filter (`policy.ts`) feed both. PostHog is for the funnel, product and fault
diagnosis. GA4 is for acquisition and the Google links (Search Console, Merchant Center, Ads). GA4 gets page views, shopping,
search (filtered words as GA4's `search` event; `site_search` when withheld), campaign, checkout-failure and contact events (`lib/analytics/ga4.ts`). Expect the two to
disagree: GA4 counts only visitors who allowed analytics. Orders in MongoDB remain the record of sales.

**Consent.** The tag is not requested before permission (no cookieless pings), never with Do Not Track or Global Privacy
Control, and never on staff or wholesale screens. Withdrawal disables it and removes the `_ga` cookies. The consent record
moved to `almina.optional-usage.v3`, so earlier approval is asked again; earlier refusals stand.

**Limits.** No `transaction_id` (the order number stays on the device; the card return is counted once per tab) and no
`gclid`, so Google Ads click attribution would need a separate decision. GA4 needs PostHog to be configured too.

**Most Enhanced Measurement options must stay off.** Scrolls may stay on (it carried only the page type). Keep off: site
search (the code sends its own filtered `search` event instead), page views on history changes, outbound clicks, form interactions, downloads and video. A local run of the real tag with this stream's settings (collection
intercepted, 5 December) sent search words (`view_search_results`), scroll events, and a second history-change page view
whose referrer held the product address and search words. The code cannot override these. Nobody with GA4 edit access may
switch those back on. The committed browser test stubs Google's script, so it cannot detect this.

**Switch on, in this order:**
1. GA4 web stream: turn off the Enhanced Measurement options listed above (all still on as of 5 December).
2. Repeat the real-tag check with intercepted collection: only the mapped events (and `user_engagement`), no withheld search words
   or product addresses in any field, one page view per navigation. **Not yet passed.**
3. Keep Google signals off. Set data retention as the owner decides.
4. Deploy, then set `GA4_MEASUREMENT_ID` on the Vercel web project and redeploy.
5. Accept analytics on the site and check GA4 Realtime. Then link Search Console and Merchant Center.
   Check that `search_term` appears in reports; if not, register it as an event-scoped custom dimension.

**Rollback:** remove `GA4_MEASUREMENT_ID` and redeploy.

The unrecorded legal review above also applies to sending data to Google.

## Search reports under the one permission (6 December 2026, not deployed)

At the owner's request the separate search-report checkbox is gone: allowing analytics now also allows the shop's own
search reports (`COMMERCE_TELEMETRY_ENABLED` on the web, `SEARCH_ANALYTICS_ENABLED` on the API). Phrases stay in the
shop's database for seven days. Analytics providers receive only the filtered words described above. The popup, footer and privacy page say so while the
reports are on. The `v3` consent record asks everyone again, so nobody's earlier approval is widened; the old
`almina.optional-search-usage.v1` value is ignored. Supersedes "separate search control" in the search document and status.

## Funnel events (6 December 2026, not deployed)

Added `cart_viewed` (GA4 `view_cart`), `product_removed_from_cart` (`remove_from_cart`), `checkout_reviewed` with payment method
(`add_payment_info`), `customer_signed_in` (`login`) and `product_saved` (`add_to_wishlist`), all filtered by `policy.ts`.
Together with existing events GA4 now sees the full shopping path. After GA4 is live, mark `purchase` and `begin_checkout` as key
events in its Admin. Not yet done: error tracking, session recording and server-side purchase events (each a separate decision).

## Amendment, 6 December 2026 (owner)

The restrictions above on medicine names, sensitive searches, page addresses and screen recording were lifted by the owner the same day:
see `MISSING_PAGES_ASSIST_2026-12-06.md`, section "Analytics". Replay, error tracking and rage/dead clicks are on (permission needed for replay);
the SDK is now the full no-external build (recorder and fault capture included, roughly 70-80 KB more gzipped, still loaded after idle).

## Replay fix (7 December 2026)

Replay was switched on in PostHog and in the code but never recorded. There were three causes:

1. `advanced_disable_flags: true` stopped the SDK from reading the project settings (`/array/<key>/config`). Replay starts only after
   those settings say it is on. That option is now off. `advanced_disable_feature_flags` and the first-load option keep `/flags` off.
   Nothing is fetched from PostHog's script host: the no-external bundle already holds the recorder.
2. The settings come from a separate host (`https://eu-assets.i.posthog.com` for the EU cloud). The page policy allowed only
   `POSTHOG_HOST`, so `proxy.ts` now also allows the matching assets host (`analyticsAssetsOrigin`) on storefront pages.
3. The full (permission) client loaded only with the next tracked event, so the page where the shopper accepted was not recorded.
   It now loads as soon as permission is given, on pages where replay is allowed.

Also on: web vitals (`capture_performance: { web_vitals: true, network_timing: false }`, and the project's web-vitals setting).
Network timing stays off because it lists request addresses. Heatmaps stay off: their data carries full page addresses, which the
sanitizer does not clean.

Once the project settings load, the SDK compresses what it sends (gzip). The browser test's stand-in provider now decompresses.
A recording uploads only after the visitor interacts with the page (scroll, mouse or touch).

Rollback: revert the change. Replay stops again, and nothing else in measurement depends on it.

## Advanced consent mode and purchase IDs (8 December 2026, owner request, not deployed)

**What GA4 showed.** The property (`al-mina-ba5a8`) had no data from 23 October to 5 December: the old storefront's tag went
with it, and the new one shipped on 6 December. Since then it receives real traffic, but only from visitors who press Accept
(4–9 a day against hundreds of Search Console impressions). The property's currency was USD; the site sends AED.

**Advanced consent mode (`GA4_CONSENT_MODE=advanced`, default `basic`).** At the owner's request Google may now receive consent
mode v2 cookieless pings from visitors who have not chosen or who refused:
- The consent default (all four types `denied`) is queued before `config` and before `gtag.js` loads, with `ads_data_redaction`.
  Accept sends `consent update` with `analytics_storage: granted`.
- Pings carry the events anonymous counting carries (`withoutPermission`): no search words, and no product name, ID, category,
  brand or price for medicines and other products that are not plain general-sale goods. No cookies or other storage.
- Refusal after permission sends `consent update denied` and removes the `_ga` cookies; pings continue. Do Not Track, Global
  Privacy Control, and staff and wholesale screens still send Google nothing; basic mode is unchanged.
- Google's state is separate from PostHog's mode (`googleMode` in `policy.ts`), so it works with `POSTHOG_COOKIELESS_ENABLED`
  off. A page already pinged is not counted again when permission arrives.
- The popup's "If you reject or don't choose…" sentence and the privacy page describe it while it is on.
- Expect little change in GA4's own user counts at this traffic: Google models unconsented visitors only above its volume
  thresholds. The pings still reach Google Ads conversion modelling. PostHog's cookieless mode is what counts every visit.

**Purchase ID.** `purchase` now carries `transaction_id`: a random UUID per order, kept on the device with the order reference
(the newest 20, `almina.analytics.purchase-ids`), so a repeat of the same order counts once. It is not derived from the order
number, which is sequential and would be guessable from any hash. The filter accepts only a UUID in `purchase_id`.

**Owner steps:** deploy, set `GA4_CONSENT_MODE=advanced` on the Vercel web project and redeploy. Rollback: set it to `basic`
(or remove it) and redeploy. The legal review noted above applies to the pings too.

**Product addresses without permission (8 December 2026).** The 6 December rules name a medicine only with permission, but the page
address of a medicine (`/products/insulin-pen--…`) still went out in anonymous counts: page views, cart and web-vitals events carry
the address and do not say what kind of product the page shows. `withoutPermission` now reduces every product address (current URL,
path, referrer, previous path) to `/products/:product`, and the GA4 tag's referrer gets the same treatment in pings. General-sale
products are still named in their own product events; brand, category and other catalogue addresses keep their names. This matters
most once advanced consent mode is on, because Google then receives pings before any choice. Two browser tests in
`tests/e2e/analytics.spec.ts` (not run in CI) still checked the rules from before 6 December and were brought up to date.
