# Storefront polish, 2026-12-23

Phased work: (1) advert landing path, (2) consent and measurement, (3) cart, checkout and account, (4) storefront visuals,
(5) admin. Phase 1 is live (23 Dec 2026, `a81a9454`). Phase 2 is live (23 Dec 2026, `5ac6a72a`). Phase 3 is live (24 Dec 2026, `37b4bb6a`).
Phase 4 is live (24 Dec 2026, `4fd9f832`). Phase 5 (admin) is built and not deployed.

## Phase 1: the page an advert opens

The first Meta advert links to `/products/arencia-vitamin-c-booster-shot-30ml--PD7149`. A first visit on a phone used to show
a delivery dialog over the page, a cookie notice over the rest, and the price and button below the first screen.

### Behaviour

| Area | Now | Where |
|---|---|---|
| Delivery sheet | Never opens by itself on `/products/<slug>`, cart, checkout, account or admin. A cart change cancels a waiting prompt, and it never opens during an add. Header control and checkout validation unchanged | `lib/location/browser.ts` `deliveryPromptAllowed`, `delivery-location.tsx` |
| Offer popups | Stay quiet on product pages too. A published popup still shows on home and listing pages | `offer-popup.tsx` |
| Cookie banner | One sentence, equal Accept and Reject, detail under Customize. Where the Meta Pixel is configured the banner and footer settings say "Analytics and ads" and name Meta | `analytics.tsx`, `lib/analytics/copy.ts` |
| Payment line | "Pay cash on delivery or by card". Card is named only when the payment service reports live card payments; if the check fails the line says cash only; hidden while checkout is closed | `lib/payments.ts`, `lib/server/payment-methods.ts` |
| Product names | "30Ml" displays as "30ml" (also in the feed). The stored name is unchanged | `lib/catalog/model.ts` `displayName` |
| Descriptions | Unmarked section headings and questions become headings. Stored text is unchanged. Page, structured data and feed share the parser, so feed text gains blank lines and drops a heading's colon | `packages/contracts/src/rich-text.ts` |

Product pages stay on the cached copy: nothing reads the request, and the payment check is a cached read.

### What did not change

- Nothing that waited for consent loads earlier. The Pixel still loads only after Accept.
- Meta `PageView` is still withheld on `/products/*` (`lib/analytics/meta.ts`). An advert optimised for landing-page views
  therefore gets little signal from this page until phase 2 decides whether general-sale products can send it.
- No price, stock, URL, order, API or database change.

### Measured on the real product, Pixel 7 (412x839, tab bar from 774)

| | Before | After |
|---|---|---|
| English: price / Add to cart bottom edge | 820 / 919 | 521 / 587 |
| Arabic: price / Add to cart bottom edge | 863 / 961 | 555 / 621 |
| Cookie banner height | behind the dialog | 140 (English), 145 (Arabic) |
| Dialog on arrival | yes | no |

### Lighthouse

Local production builds of the old and new code against the same recorded catalogue, phone profile, runs alternating between
the two. Photos came from a local copy with a fixed delay: with the real image host, the product page flips between 76 and 86
on **both** versions depending on when its photo lands, so single live runs mislead.

| Page | Performance before / after | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Product (3 pairs) | 86 / 86 | 100 / 100 | 93 / 93 | 63 / 69 |
| Home (5 pairs, throttling applied) | 67 / 67 | 100 / 100 | 93 / 93 | 63 / 63 |
| Category (4 pairs, throttling applied) | 83 / 83 | 100 / 100 | 93 / 93 | 63 / 63 |
| Cart (3 pairs) | 68 / 72 | 100 / 100 | 93 / 93 | 66 / 66 |
| Checkout (3 pairs) | 64 / 65 | 100 / 100 | 93 / 93 | 66 / 66 |

Home and category were repeated with throttling applied because Lighthouse's simulated figure swung by up to 17 points
between runs of the same code (home simulated medians: 76 / 69, then 79 / 71; category 86 / 84). With it applied, all runs of
each page agreed within one point. SEO is low locally only because a development host is `noindex`. Cart and checkout still
shift while loading (0.17 to 0.21, as before): phase 3.

### Rollback

Redeploy the previous website build. There is no data to undo.

## Phase 2: consent and measurement

### Meta blocks this shop's purchase events (needs the owner)

Meta's public settings file for the pixel (`connect.facebook.net/signals/config/1211709261204777?v=…&domain=alminapharmacy.com`, read
23 Dec 2026) lists `restrictedEventNames: AddToCart, InitiateCheckout, Purchase` and turns on `ProtectedDataMode`. With another domain in
the same address both are absent, so the restriction belongs to the domain. Run with that file, Meta's script drops those three events in the
browser and cuts every page address to the bare domain. `PageView` and `ViewContent` pass. The likely reason is Meta's "health and wellness" data
source category; the category name itself can only be read in Events Manager.

- A campaign optimised for purchases gets no purchases to learn from. Landing page views or `ViewContent` are the usable goals for now.
- The Conversions API is unlikely to help: third-party guides agree the category limits cover server events too. Meta's own help page could not be
  read, so this is not confirmed. Sending purchases under another event name would be evading the restriction and is not done.
- Owner: Events Manager -> dataset "Al Mina Storefront" -> Settings -> Manage data source categories. Read the category, and request a review if
  offered (a general retail pharmacy, most of the range is skincare, hair, baby and personal care).

### What Meta receives now (only after Accept, no privacy signal)

| | Before | Now |
|---|---|---|
| General-sale product page, ordinary retail category | `ViewContent` only | `PageView` and `ViewContent` |
| Accept pressed on a product page | nothing at all | that page and product, once |
| Condoms, sexual wellness, first aid, devices, vitamins, unknown categories | `ViewContent`, `AddToCart` | nothing |
| Products named for a condition or dose form (minoxidil, lice, acne, eczema, tablets) | `ViewContent`, `AddToCart` | nothing |
| Medicines, search, account | nothing | nothing |
| Category pages for a health matter, brand pages, guides | `PageView` | nothing |

`lib/analytics/meta.ts`: categories are allowed by name and anything unknown is withheld. On 23 Dec 791 of 1,803 products qualified. The pixel reads the
address when it sends, and queues events until its settings file has loaded, so events wait in memory until the settings are in and the shopper
is on a page whose address may be seen. An address with an unlisted query key (`q`, `brand`, `utm_term`, `token`) is never seen; **an advert must
use only `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_id`** (Meta's click IDs `fbclid`, `brid`, `waaem` are allowed). The name
list is a filter, not a guarantee; the privacy page says so. `Referrer-Policy` is now `strict-origin`, so Meta and Google no longer
see the previous page's address.

### What no longer waits for consent

The shop's own daily totals (`/api/commerce-events`): a count per event per day, no identifier, product, search words or device storage, deleted after 90
days. They still stop for Do Not Track, Global Privacy Control and staff devices, and skip robots. The report says `consent: false` when there is none.
**Daily counts will jump on release day and are not comparable with earlier ones.** Cart, language, delivery area, saved items and recently viewed
never waited. GA4 is told about Accept at once, not with the next action.

### What still waits, and why

- **Pixel and advertising cookies.** Unchanged.
- **Search words** (seven days, linked to results opened and bought).
- **Campaign tags saved with an order.** They attach to a named customer's order. Most secondary sources (Stephenson Harwood, CMS, Chambers) say the
  UAE data protection law has no general "legitimate interests" ground; Baker McKenzie lists one. The statute's text could not be read. Anonymous
  counts already carry the campaign through to a completed checkout, so little is lost.

### Asked again

The permission key moved to `almina.optional-usage.v4`. The pixel went live on 21 Dec but the question named Meta only from 23 Dec, so an earlier Accept
did not cover it. Earlier refusals stand.

### Release

Merge deploys both halves. The API must be live for `consent: false` to be accepted; until then those counts are refused silently and nothing else is
affected. No database change. Roll back by redeploying the previous website build; the API may stay.

### Checked

Meta's real script and both real settings files (restricted and unrestricted), with every request to Meta caught on this computer: nothing before a choice;
one `PageView` and one `ViewContent` on Accept and again after a reload; nothing from a medicine, search or account page; events held over a medicine page left
only from the next safe page; Meta's automatic collectors sent nothing.

### Lighthouse

Phone profile, throttling applied, old and new builds alternating on the same recorded catalogue. Performance before / after: product 91 / 91,
home 67 / 67, category 82 / 82 (6 pairs), cart 66 / 66 (6 pairs), checkout 83 / 83; three pairs where not stated. Only performance was measured
this time. Not comparable with phase 1's product, cart and checkout figures, which used simulated throttling.

### Browser suite

345 of 346 passed. `branch-accounts.spec.ts:4` is a timing flaw in the test, not in this change: it signs out behind an open orders page and
opens the login page while the orders page is itself redirecting there. It passed two of three reruns.

### Follow-up found

Clobex Shampoo is stored as a general product. It normally contains clobetasol, a prescription-strength steroid: a pharmacist should check its product
type. It is withheld from Meta by name meanwhile.


## Phase 3: cart, checkout and account

### Behaviour
- **Checkout opens for everyone.** The "sign in or continue as guest" step added on 30 Nov (`MOBILE_SHOPPING_2026-11-30.md`)
  is gone, and so is the detour that sent members without a saved name or mobile to `/account` first. Signing in is one
  optional row at the top of checkout; it keeps completed delivery details and offers the way back. In the last 30 days
  three shoppers met the old step and none continued as a guest: a small number, so a reason to look, not proof.
  `/checkout?guest=1` still works.
- **Cart.** Removing a product is immediate, with Undo. A line above the stock says "Only N left" with one button that
  fixes it, and checkout waits until it is fixed (before, the shopper only found out after filling in the address). The
  "+" stops at the stock.
- **Checkout on phones.** The product list folds to one row. Building, flat and note fold away when the chosen address
  already has them. Stock and minimum-order errors link to the cart. An answer we cannot read is reported as our fault;
  it used to say "Check your contact details".
- **After ordering.** Members get "Track your order" first; guests are offered sign-in to follow the order. Card on
  delivery read "Paid by card" on the receipt; it now says "Pay by card on delivery". The card-payment result page lists
  the products.
- **Account.** The address form opens only when asked for, removing asks first, and an emirate outside today's list is
  kept. A first saved address starts ticked as the default. "Buy again" checks all products in one request and names the ones that are not available.
- Loading states have the shape of the page they replace, and every state reserves the first screen.

### What did not change
Prices, stock rules, totals, the review (`quote`) and order requests, idempotency, pending-order recovery, payment and the
API. Stock on the cart page is guidance; the server still decides at checkout. No migration.

### Measurement
`checkout_signin_required` stops firing and `checkout_guest_continued` now fires once for each signed-out shopper who
opens checkout with products. Funnels that compare either event across this release will show a break.

### Lighthouse
Phone profile, throttling applied, old and new builds alternating on the same recorded catalogue, with two products in the
cart (earlier phases measured an empty cart, and their "checkout" was really the sign-in page). Medians, three pairs; one
pair for account.

| Page | Performance before / after | Layout shift before / after |
|---|---|---|
| Cart | 92 / 94 | 0.088 / 0 |
| Checkout | 68 / 69 | 0.012 / 0 |
| Account (signed out) | 81 / 91 | 0.211 / 0.018 |
| Product | 91 / 91 | 0 / 0 |
| Home | 69 / 69 | 0.007 / 0.007 |
| Category | 90 / 90 | 0.007 / 0.007 |

Accessibility, best practices and SEO are unchanged on every page. Signed-out account pages
now send the sign-in card with the page instead of after a session request.

### Browser suite
353 tests: 350 passed on the full run. Two of the other three were tests that needed updating (the address form opens on
request; the cart bar was still sliding in) and one was a sign-in timeout while a build ran alongside. All three, and every checkout, card-payment and delivery-zone
test, pass on the final build (56 of 56).

### Rollback
Revert the release. Nothing is stored in a new form, so no data step is needed.

## Phase 4: storefront visuals and Arabic

### Behaviour

| Area | Now | Where |
|---|---|---|
| Policies | Privacy, terms, returns and delivery are in Arabic when the site is. English wording is unchanged. Each has a contents list and one layout | `components/policies/` |
| Privacy date | Says 23 December 2026, the day its text last changed. The other three keep 25 October 2026 | `lib/policies.ts` |
| Contact, about, guides, saved | Arabic, one card style, saved list no longer calls the server when it is empty (that failure showed as an error) | `contact-page.tsx`, `about-page.tsx`, `saved-products.tsx` |
| Product text in Arabic | English descriptions read left to right with their full stops in the right place. The category in the specification table is the translated one | `product-information.tsx` |
| Brands | A to Z jump row and letter groups; two per row on a phone | `brands-page.tsx` |
| Arabic type | Taller lines where marks were clipped or crowded, no letter spacing, correct plurals after numbers | `storefront-system.css`, `lib/i18n.ts` `arabicCount` |
| Pharmacy name | One Arabic spelling, «الميناء», where three were in use. The owner is to confirm it | `lib/i18n.ts` and page copy |
| Small motion | Home feature cards and arrows respond to a mouse. Transform only; nothing on touch, nothing with reduced motion | `storefront-system.css` |

`content-pages.css` is loaded only by the policy, contact, about, guides and brands pages. When these rules sat in the shared
file every shop page downloaded them.

### Needs a person
- The Arabic policies are a translation by Claude. Someone fluent, ideally with legal knowledge, should read them.
  `tests/policy-pages.test.ts` checks structure, links, numbers and consent button names under every switch combination,
  not the quality of the language.
- `lib/policies.ts` holds a separate date for the privacy page. Change it whenever that page's text changes, in both languages.

### Lighthouse
Mobile, phase 3 and phase 4 builds measured in turn on the same machine and recorded data. Medians of 5 pairs (home) or 3.
The fee table and its keyboard access changed after these runs; that stylesheet is not loaded on any page below.

| Page | Performance before / after | Layout shift before / after |
|---|---|---|
| Home | 71 / 70 | 0.007 / 0.007 |
| Category | 91 / 90 | 0.007 / 0.007 |
| Product | 91 / 91 | 0 / 0 |
| Cart | 92 / 92 | 0 / 0 |
| Checkout | 69 / 70 | 0 / 0 |
| Account (signed out) | 91 / 91 | 0.018 / 0.018 |

One point is within the spread between runs (home ranged 67 to 75). An earlier run of 3 pairs read home 74 / 72 and product 96 / 94. Total main-thread work on home over 13 loads each was
942 ms before and 934 ms after. Accessibility, best practices and SEO are unchanged.

### Rollback
Revert the release. Website only; nothing is stored.

### Browser suite
All 357 tests passed. Afterwards the delivery table began to say "Free" where the fee is zero and one saved-list test was added;
the content and public page specs were run again on that build and pass.

## Phase 5: admin dashboard, website, products and banners

Admin screens only. No API, database, price, stock, order or URL change, and nothing in the storefront's own components.

### Broken things fixed

| Problem | Cause | Fix |
| --- | --- | --- |
| Staff dashboard under-counted orders (test data: 19 dispatched instead of 57) | Tiles counted only the latest 25 orders | Tiles read `orders/counts`, which uses the same permission scope as the order list. It stops at 1,000 per status, shown as "1,000+". A failed read shows a dash, never a zero |
| Reports chart was blank | The bars had no colour | Bars are drawn, and fill the card |
| Every dropdown had lost its arrow | The arrow's `url()` held spaces, so the class name was split | Fully percent-encoded in `selectClass` |
| Products was 333px wider than a tablet, Reports 136px wider than a phone | A hidden label escaped the table's scroll area; a grid had no phone column | Scroll area is the positioning parent; explicit column |
| Page form ran in two uneven columns | A child spanning two columns created the second one | `col-span-full` in a one-column form |
| Opening Website & growth repeatedly hit the request limit | Every tab loaded at once | A tab loads when first opened, then stays mounted, so unsaved edits are kept |
| Campaign times were typed in UTC, homepage and coupon times in UAE time | Separate conversions | One helper, `lib/admin/uae-time.ts`. Stored values stay UTC; existing schedules do not move, they are only shown in UAE time |
| Order numbers and statuses broke mid-word in Recent orders | Inherited `overflow-wrap: anywhere` | Cells stay whole; the time sits under the order number |
| The chosen product type looked the same as the others | Same fill for both states | Ink border and weight on the chosen one |

### Clearer

- Dashboard: figures are not repeated, changes carry an arrow as well as a colour, order totals always show two decimals,
  and the notes are in plain words. "Each day runs from 4 am to 4 am UAE time" describes the unchanged UTC day.
- Banners say whether each one is in the homepage carousel, and for which language. `lib/admin/banner-carousel.ts` follows the
  storefront rule (newest 25, visitor's language, first eight). Keep it in step with `getBanners` and `homepage.tsx`.
- Publishing or unpublishing the homepage, and replacing the Arabic draft, ask first in the shared dialog.
- A rejected page save names the field to check instead of printing the validation report.
- Buttons, fields, tabs, filter chips and the order strip are at least 44px tall on phones. Links inside sentences and table cells keep their text height.

### Not changed

- `brand-manager.tsx` still uses the browser's own prompt for unsaved changes, because that check must answer immediately.
- Top products show their rank, not a photo: the report does not return images and the API was left alone.

### Checks

Unit 653 passed, API 209 passed, browser 362 covered: 361 in the full run, and the staff totals test, corrected, in a rerun of
27. Admin screens measured at 360, 390, 768 and 1440px have no sideways scrolling.

Customer pages use the same stylesheets byte for byte, and their downloads differ by at most 24 bytes. Mobile Lighthouse, phase 4
and phase 5 builds measured in turn, medians of 3 pairs. Compare within a row; the machine was slower than in earlier phases.

| Page | Before | After |
| --- | --- | --- |
| Home | 66 | 66 |
| Category | 82 | 82 |
| Product | 90 | 91 |
| Cart | 72 | 72 |
| Checkout | 68 | 69 |
| Account | 90 | 90 |
