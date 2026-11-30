# Shopping flow review — 30 November 2026

Branch: `codex/mobile-storefront-checkout`, following `7a605dd`. Local changes only; no production deployment or settings changes.

## Scope and evidence

Reviewed browse/search/filter, category directory, product gallery/options, saved products, cart, sign-in/profile, saved addresses, checkout review, card cancellation/retry/cash conversion, receipt and account-history paths. Source review covers server price/stock/payment ownership, cookie/CSRF boundaries, private cache policies and analytics sanitization. This is a scoped engineering review, not a penetration test or a certification of every integration.

Eight public production GETs (plus one header check) used the existing `node` user agent allowance, without customer credentials or writes. They cover home, categories, offers, one product, cart, account, robots and sitemap index. Evidence is retained locally under ignored `outputs/flow-review-2026-11-30/`. Functional tests use isolated local catalogue/commerce fixtures; no real payments or notifications are sent.

## Gaps fixed

| Priority | Gap | Change and evidence |
|---|---|---|
| P1 | Unreadable pending-order data had no dedicated stop/recovery state. The ordinary guest flow could still be reached despite uncertainty about a previous submission. | Preserve recovery data and show Check your previous order, Check again and Contact. No order form or fresh-payment action is offered until recovery is readable. Regression checks reload and preservation. |
| P1 | Address responses could populate a picker after it closed or after a newer open, potentially showing a previous shopper's list. | Clear the list on open/close/session changes; scope every response to the current open and discard late results. Existing server authentication remains authoritative. |
| P2 | A saved device pin was applied before recovering a card-return draft. Its delayed field fill could add an old building/flat/note to the recovered recipient, or expire before a slow account read mounted the form. | Recover pending/draft intent first; use the device pin only for a fresh checkout. Queue fresh-place fields until the form attaches, without retry timers. Tests check draft precedence and a delayed account response. |
| P2 | Checkout-return sign-in fetched purchase history even though it immediately navigates to checkout. | Skip history for this account-entry mode. A normal account page still loads history and maintains late-response safeguards. |
| P2 | Completed retail sign-in fetched the same authenticated identity twice. | Pass the already-read identity to the account session; refresh again after a profile write when necessary. Initial guest probe plus verified read: 3 reads before, 2 after. |
| P2 | Search suggestions could be requested after the shopper dismissed the panel. | Run debounce/fetch only while open; abort on close. Closing before debounce: 1 request before, 0 after. Keyboard reopening still requests suggestions. |
| P2 | The old category creator's generic list icon counted as custom artwork, preventing product-photo fallback. | Recognize its exact legacy filename as a placeholder. Valid uploaded/Cloudinary artwork retains priority; a real category product photo can replace the icon. No media or database records deleted. |
| P2 | Contact validation used a single generic error and did not focus the invalid field. | Inline name/mobile errors, invalid-field descriptions, focus the first error, preserve typed values and normalize the phone before saving. English/Arabic copy retained. |

Six targeted checks failed on the previous production build artifact before fixes. The generic-icon case is established by the legacy category creation source and a fixture that explicitly contains that filename; its first baseline check was inconclusive because category metadata was already cached. The inline-error check was added with the refinement. Before/after counts are local deterministic tests, not projected production savings.

## Production SEO and performance sample

| Page | Status | Decoded HTML bytes | Complete response time |
|---|---:|---:|---:|
| Home | 200 | 373,202 | 3,555 ms |
| Categories | 200 | 117,255 | 270 ms |
| Offers | 200 | 162,430 | 386 ms |
| Sample product | 200 | 143,884 | 574 ms |
| Cart | 200 | 63,238 | 194 ms |
| Account | 200 | 62,527 | 172 ms |

One sample each, from outside the UAE. Times include body download; they are neither server CPU measurements nor Core Web Vitals. Sizes are decoded HTML, not compressed/billed transfer. No causal claim about cold starts is established by this sample.

Verified in this sample:

- Public catalogue routes have titles and canonical URLs; sampled public browse/product pages have one H1. Cart/account are noindex. The account's initial loading HTML has no H1; it is a private client sign-in surface, not an SEO landing page.
- Robots and sitemap index return 200; the index lists static, product and category child sitemaps. This does not prove every child URL is indexed.
- Chromium parsed captured server HTML with JavaScript disabled: home/category contain Organization/Pharmacy and WebSite schema; the product also contains Product with offers and BreadcrumbList. Serialized RSC copies were not counted as duplicate JSON-LD nodes. This is not a Google Rich Results eligibility test.
- Nonce CSP is present, with no production script unsafe-inline/unsafe-eval, object-src none, HSTS and strict-origin-when-cross-origin referrer policy. Existing auth, CSRF, private/no-store customer reads and server-owned commerce remain intact.
- Analytics source disables autocapture and session recording, and sanitizes allowed events/URLs. No new customer/contact fields are sent to analytics.

## Next improvements requiring more evidence or an owner decision

1. **Homepage payload and real UAE latency.** Investigate the 373 KB decoded document: repeated product shelves, serialized props and optional sections. Use existing consented real-user LCP/INP/CLS and UAE measurements before removing merchandising. No measured production traffic/CPU/dashboard data was available in the connected tools for this review. Keep nonce HTML dynamic and fresh checkout/stock; do not replace security with public page caching.
2. **Arabic discoverability.** Language currently adapts on the same URL. Google warns that locale-adaptive sites may not have all variants indexed and recommends distinct locale URLs plus hreflang. Plan an additive `/ar/` migration with reciprocal alternates and preserved English URLs; do not silently change current URLs. [Google guidance](https://developers.google.com/search/docs/specialty/international/locale-adaptive-pages).
3. **Catalogue naming/content.** The sampled Sebamed URL still renders the imported title “S M Intimate Wash Foam Ph 3.8 150 ml”. Review brand/product names, descriptions, GTINs and images in the admin against supplier evidence. Do not infer medical claims or rewrite catalogue data from a URL slug.
4. **Payment operations.** Confirm actual successful Stripe webhook deliveries to the corrected Render destination and reconcile events from the suspended old server. The local payment suite cannot prove external destination/signing-secret configuration. No real charge/refund was attempted.
5. **Delivery promise.** Keep the owner-requested free-RAK copy aligned with the live service-area/fee policy. This review did not change fees, zones, availability or order totals.
6. **Shared-device policy.** Saved delivery pins remain intentionally device-local; pending payment recovery remains tab-local. Session tokens remain HttpOnly. Decide whether explicit Forget this device controls/expiry are wanted for address and recent-search history; never discard unresolved order recovery automatically. [OWASP storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html).
7. **Hosting/bot evidence.** Review real UAE traffic, verified-bot classifications and Render cold-start/availability data before changing firewall or plan settings. User-agent matching is not an authentication boundary. No settings changed here.

## Verification and rollout

Passed: typecheck, lint without warnings, production foundation build, unit tests (387 passed, 3 skipped), API tests (166), all five smoke scripts, and the dependency security audit (root/backend: zero high or critical advisories). The main 91-case browser suite passed across account, search, mobile shopping, addresses, checkout and Stripe. After the form-mount refinement, a fresh production build passed all 49 focused flow/checkout/payment cases, including the ninth new regression for a delayed account read. The final recovery card was also inspected in a running mobile development browser; Next MCP reported no compilation/runtime issues. The final card-padding adjustment received a fresh production build and targeted recovery check. Tests use synthetic Google/Stripe adapters and local database fixtures. Physical-device keyboard behavior, real provider popups, external webhook delivery, search rankings, field Core Web Vitals, and Vercel plan usage are not claimed as measured.

No migration or new dependencies. Existing stock/price cache bounds unchanged. Rollback: revert this review commit; preserve pending order data. The earlier branch's API additions still need deployment before its web rollout, as documented in MOBILE_SHOPPING_2026-11-30.md.
