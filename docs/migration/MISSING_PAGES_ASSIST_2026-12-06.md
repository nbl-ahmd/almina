# Removed pages that help the visitor (6 Dec 2026)

## Trigger

Search Console (3 months, `sc-domain:alminapharmacy.com`) shows two addresses for a medicine the shop has taken down that still rank:
`/brands/viagra` (impressions reported in Search Console's recommendations) and `/products/viagra-50-mg-30-tablets--PD6589`
(query "viagra abu dhabi", position 10.5, 11 impressions, 1 click). Live check with `curl -A node`: both return 404, and the
`/search?q=viagra` page returns 200. The rest of the account's traffic is small (brand name and local-pharmacy queries), so this is a
demand signal worth keeping, not a volume problem.

## Decision (revised 6 Dec 2026, owner): listed items rank as a real page, everything else stays a 404

Owner's instruction: the pharmacy is licensed and may sell prescription medicines over the counter through the pharmacist, so listed
items should keep ranking and lead to the WhatsApp flow; they are not sold on the website.

- **Pharmacist-assisted items** (Website & growth → Pharmacy details) now render a **real 200, indexable page** at the old address
  (`/brands/{name}` and any `/products/{name}--PD…` address whose words contain the item name). Copy: supplied by the pharmacist, not sold
  through the website, a valid prescription is reviewed first. No price, no cart, no "buy", no Product structured data. Title and
  description are set for search ("{name}: ask our pharmacist | Al Mina Pharmacy Ras Al Khaimah"), English and Arabic. Product
  addresses declare the brand-style address as canonical, so the old product URL consolidates onto one ranking page.
- A 404 status cannot rank, which is why the status changes for listed items only. Anything else that no longer exists (unlisted removed
  products, brands, categories, unknown addresses) keeps **404 + noindex** and the same funnel, so Google still drops junk.
- Not done: adding the pages to the sitemap, because the open category-SEO PR (#162) edits the sitemap. After it merges, list
  `/brands/{slug}` for each assisted item. Until then Google keeps them through the existing ranking and internal links.
- **Owner's responsibility:** advertising and search visibility of prescription-only medicines is regulated in the UAE (health authority
  rules, and Google Ads/Merchant Center policies, which this page does not use). The page names the medicine and offers a pharmacist
  conversation only; it makes no claims. Review the wording with the pharmacy's regulatory contact.
- Stored in its own `growth_settings` document (`_id: 'assisted'`) with `GET /api/v1/growth/assisted` (public) and `GET/POST
  /api/v1/admin/growth/assisted` (admin, revisioned). Kept off the strict pharmacy-profile schema so deploy order is free.

## Where the pharmacist call to action now appears

| Place | Source tag |
| --- | --- |
| Listed (pharmacist-assisted) item, old product or brand address: real 200 page | `assisted_page` |
| Any other removed page: product, brand, category, offer, unknown address (404) | `not_found` |
| Search with no results (not when search is unavailable) | `search_empty` |
| Product page that is out of stock | `out_of_stock` |

The WhatsApp number comes from the existing helper `whatsappLink` (verified number under Pharmacy details, otherwise the published
number in `lib/policies.ts`). Nothing is hard-coded.

## Analytics (owner decision, 6 Dec 2026: more data, medicine names included)

PostHog (`lib/analytics/client.ts`, now the full bundle with the recorder, loaded after idle, only when something may be sent):
- **Session replay**, only with permission ("full" mode), never in anonymous counting. Every input is masked (`maskAllInputs`); elements can
  be marked `data-ph-mask` / `data-ph-block`; network bodies are not recorded; recording is **stopped on account, cart, checkout, saved,
  unsubscribe, admin and wholesale screens** (`replayAllowed`), so addresses, phone numbers and card details are never recorded. Page text
  (product names, prices) is visible in replays by design.
- **Error tracking** (`$exception`), **rage clicks** and **dead clicks**, web vitals (already on). Heatmaps and network performance stay
  off (network capture records request URLs).
- **Medicine names and addresses**: every product is named (prescription medicines included; non-general-sale products only with
  permission, never in anonymous counts), search words are kept except phone/email/ID-like text, and catalogue addresses
  (`/products/…`, `/brands/…`, `/categories/…`, offers, guides) keep their real slug. Order, account and unusual addresses stay page
  types; query strings other than campaign tags are dropped.
- Events: `not_found_viewed`, `assist_page_viewed`, `contact_clicked` (adds `contact_source`, `missing_section`, `missing_term`,
  `assisted`), `$exception`, `$snapshot`, `$rageclick`, `$dead_click`. The deny-by-default sanitizer still drops everything not listed;
  structured fault and replay payloads are accepted only from the SDK's own keys and capped at 2.5 MB.
- Consent banner and privacy page now describe replay, error reports and named medicines (English and Arabic).

GA4 (`lib/analytics/ga4.ts`) receives, besides the shopping events: `page_view` with `page_type`, `page_not_found`,
`view_pharmacist_page`, `generate_lead` with `lead_source`, `item_name`, `pharmacist_assisted`, `web_vitals`, `exception`, `rage_click`,
`dead_click`, and the cleaned address with real slugs. Ad storage, ad user data and personalisation stay denied and Google signals
stay off (turning them on needs separate advertising consent). **Owner actions in GA4 admin:** register `page_type`, `section`,
`item_name`, `lead_source`, `pharmacist_assisted`, `metric_name`, `metric_value` as custom dimensions/metrics; mark `generate_lead` as a
key event; Enhanced Measurement may now be switched on (scrolls, outbound clicks, file downloads).

PostHog reading guide: `not_found_viewed` / `assist_page_viewed` by `missing_term`; `contact_clicked` where `contact_source` is
`assisted_page`, `not_found`, `search_empty` or `out_of_stock`, by `missing_term`; replays filtered by those events; errors under Error
tracking.

## Rollback

All additive. Remove the components and the `assisted` endpoints to return to the old page; the stored `assisted` document is ignored
by older code. No collection, price, stock or URL changed. The storefront 404 status and noindex are unchanged.

## Not changed / owner actions

- `http://` and `www.` variants of the home page still show impressions in Search Console; confirm the redirect rules at the host.
- Search Console: once deployed, request indexing for `/brands/viagra` and the product address, and add assisted pages to the sitemap after #162.
- Redirects for renamed or moved addresses already exist (product replacement table, category name slugs 308, legacy ids). No new
  redirect was added because nothing in Search Console points at a moved address.

## Sitemap and live-setup follow-up (2026-12-06)

- The static sitemap (`/sitemaps/static/first.xml`) now lists `/brands/{slug}` for every item on the pharmacist-assisted list, so those pages can be
  discovered and indexed. An item whose name matches a real (even thin, noindex) brand is left out, because a sitemap must not submit an excluded
  address. Arabic uses the same address (language comes from the cookie), so no extra entries. After deploy: resubmit `https://alminapharmacy.com/sitemap.xml`
  in Search Console and request indexing for `/brands/viagra`.
- PostHog project 376797 settings changed on 2026-12-06: `autocapture_exceptions_opt_in` and `capture_dead_clicks` on (error tracking and dead clicks
  were off at project level, which would have kept the SDK settings from taking effect), and replay minimum duration 2s to skip empty sessions.
  Rollback: set those three back to false/null in project settings.
- GA4 property `414471023` had only about 65 page views in 28 days and none of the new events (not deployed yet). Custom dimensions and key events must be
  registered in the GA4 admin UI (the available connector is read-only): `contact_source`, `missing_section`, `missing_term`, `assisted`; mark `generate_lead` as a key event.

## Generic removed-page copy (2026-12-06, owner request)

A removed page never names the product. Title, body and the prefilled WhatsApp message are the same for every removed address
("Can't find what you need? Ask our pharmacist" / "I couldn't find the product I was looking for on your website"), in English and Arabic.
The words from the address still go to analytics (`missing_term`), so demand per removed page stays visible. The visitor's own words
are used only where they typed or chose them: the empty-search card, the sold-out card, and the page of an item the pharmacist lists
(which is the page about that item). Copy follows plain conversion practice: say what happened in one clause, give the benefit
(check it, suggest an alternative, point to the right product), one primary action, one line removing friction (no sign-up, the message
goes to the pharmacy). No stock, speed or price promises, and no medical claims.

Update (owner request): the page of a pharmacist-listed item uses the same generic title, body and WhatsApp message as every removed
page. Only the metadata (browser title and search description) names the item, so the page can still rank for it. The one-line
prescription note stays on listed pages as a safeguard.
