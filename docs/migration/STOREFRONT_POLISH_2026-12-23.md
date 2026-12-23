# Storefront polish, 2026-12-23

Phased work: (1) advert landing path, (2) consent and measurement, (3) cart, checkout and account, (4) storefront visuals,
(5) admin. Only phase 1 is written here. Nothing in it is deployed yet.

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
