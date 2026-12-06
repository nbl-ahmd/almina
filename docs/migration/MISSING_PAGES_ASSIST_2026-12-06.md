# Removed pages that help the visitor (6 Dec 2026)

## Trigger

Search Console (3 months, `sc-domain:alminapharmacy.com`) shows two addresses for a medicine the shop has taken down that still rank:
`/brands/viagra` (impressions reported in Search Console's recommendations) and `/products/viagra-50-mg-30-tablets--PD6589`
(query "viagra abu dhabi", position 10.5, 11 impressions, 1 click). Live check with `curl -A node`: both return 404, and the
`/search?q=viagra` page returns 200. The rest of the account's traffic is small (brand name and local-pharmacy queries), so this is a
demand signal worth keeping, not a volume problem.

## Decision: a real 404 page that leads with the pharmacist, not a redirect

- A redirect to `wa.me` is an off-site redirect from a page address. Google treats it as a poor or soft-404 destination, the
  visitor loses the page context, and a crawler follows it to a login-style chat page. It also keeps a prescription medicine
  address "alive" in the index.
- The page keeps **404**: the item really is not sold online, Google drops the address, and nothing prescription-only is shown as
  purchasable. Next.js 16 gives `404` plus `noindex` when `notFound()` runs before streaming. A 410 cannot be produced by a page
  in the App Router; the difference is negligible for these volumes.
- The page itself converts: heading from the address ("Looking for Viagra?"), a large WhatsApp button with the message prefilled
  (`Hi, I was looking for viagra on your site, could you assist me?`), call link, search box, live categories and brands, store
  details. English and Arabic (the language cookie decides, as on the rest of the storefront).
- **Pharmacist-assisted items** (Website & growth → Pharmacy details): names the shop only supplies through the pharmacist. A match
  (whole words, in order, English or Arabic name) changes the copy to "ask our pharmacist": supplied by the pharmacist, not sold on the
  website, a valid prescription is reviewed first. Status stays 404 and noindex. Stored in its own `growth_settings` document
  (`_id: 'assisted'`, additive, default empty) with its own endpoints, `GET /api/v1/growth/assisted` (public) and `GET/POST
  /api/v1/admin/growth/assisted` (admin, revisioned). It is deliberately **not** a field on the pharmacy profile: that schema is strict, so
  a new key in the profile response would break a storefront or admin that has not been redeployed yet. Deploy order is therefore free
  (API first or web first): an older API answers 404 for the list and the storefront treats that as "nothing listed".
- Not done on purpose: an indexable 200 page for a prescription medicine. That would keep the ranking but advertises a
  prescription medicine to the public; it needs the owner's and the regulator's guidance first.

## Where the pharmacist call to action now appears

| Place | Source tag |
| --- | --- |
| Any removed page: product, brand, category, offer, unknown address | `not_found` |
| Search with no results (not when search is unavailable) | `search_empty` |
| Product page that is out of stock | `out_of_stock` |

The WhatsApp number comes from the existing helper `whatsappLink` (verified number under Pharmacy details, otherwise the published
number in `lib/policies.ts`). Nothing is hard-coded.

## Analytics (PostHog, existing consent rules)

- New event `not_found_viewed`: `missing_section` (products, brands, categories, offers, other), `missing_term`, `assisted`, `locale`.
- `contact_clicked` (existing, `channel`) gains `contact_source`, and for removed pages `missing_section`, `missing_term`, `assisted`.
- `missing_term` is the cleaned words of a dead address (letters, digits and spaces, at most 60). It is a narrow exception to "slugs
  never leave the shop": the address came from a public link or search result, not from the shopper. It is **withheld** when the
  words match a pharmacist-listed item or a name the analytics policy already keeps out (`sensitiveName`: conditions, intimate use):
  those are counted by `missing_section` and `assisted` only, so a persistent device id is never joined to a medicine name.
  Search Console shows which medicine addresses get impressions. **Owner decision:** if the owner wants the medicine names in
  PostHog too, relax `analyticsTerm` in `lib/storefront/missing.ts` (one function) and update the privacy notice first.
  Search words and product names of out-of-stock pages are never sent (free text or health information); they only go into the
  message the visitor chooses to send. The sanitizer drops everything else, including message text and phone number. The
  GA4 mapping ignores the new event and only sees `generate_lead` with the channel.
- The root `not-found` (addresses that match no route) now mounts `<Analytics>` like the storefront layout, so those dead links are
  counted too. Edge: a 404 under `/wholesale/...` that matches no route also shows the consent banner; the sanitizer drops its
  events and the content security policy blocks the provider there.
- Reading it in PostHog: `not_found_viewed` broken down by `missing_term`; `contact_clicked` with `contact_source = not_found`
  broken down by `missing_term`.

## Rollback

All additive. Remove the components and the `assisted` endpoints to return to the old page; the stored `assisted` document is ignored
by older code. No collection, price, stock or URL changed. The storefront 404 status and noindex are unchanged.

## Not changed / owner actions

- `http://` and `www.` variants of the home page still show impressions in Search Console; confirm the redirect rules at the host.
- Search Console recommendation for `/brands/viagra`: nothing to submit; the 404 will drop out over weeks. Do not request removal.
- Redirects for renamed or moved addresses already exist (product replacement table, category name slugs 308, legacy ids). No new
  redirect was added because nothing in Search Console points at a moved address.
