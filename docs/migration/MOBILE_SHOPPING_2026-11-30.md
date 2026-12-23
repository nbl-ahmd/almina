# Mobile shopping and saved checkout — 30 November 2026

Branch: `codex/mobile-storefront-checkout`. Not deployed.

## Customer experience

- The floating WhatsApp link uses the WhatsApp glyph in white on its green (#25D366), without loading a widget or adding scripts.
- The PDP gallery explicitly fills its column. The product remains contained, with no cropping or stretched artwork. The single-photo gallery no longer shrink-wraps its square well on phones.
- The mobile cart pill has 24px side margins, a 420px maximum width, and 16px clearance above the navigation (including safe area once). WhatsApp moves with the cart pill. Product-card add/quantity controls move 8px lower, retaining their touch targets.
- The account sign-in card keeps its centered column and 16px corners on phones instead of conflicting negative margins. Guest checkout is visible before sign-in fields.
- (Replaced on 23 Dec 2026: checkout opens directly, see `STOREFRONT_POLISH_2026-12-23.md`, phase 3.) Checkout without a verified customer session offers sign-in on `/account?checkout=1`. The guest action opens `/checkout?guest=1`; that parameter is only a presentation choice, never authentication. Signed-in customers return to checkout after completing their contact details. Native document navigation retains the nonce CSP and Google integration policy.
- A verified account saves name and mobile once. Its email remains controlled by the verified sign-in provider. Account contact details can be edited later; checkout prefills them and shows a compact contact summary. Delivery recipient edits remain specific to that order.
- A confirmed delivery pin shows the address as text and a Change button. Building, flat and rider notes are included in the summary, rather than exposed fields. Change opens the existing address sheet, where current details can be edited or another address chosen. Selecting a new address clears the previous building/flat/note, including intentionally empty values. Choosing a manual area clears the old pin/address and invalidates the reviewed quote.
- Category directory tiles use an available public product photo when no category artwork is set. Curated category artwork remains first priority. Missing artwork still has an accessible fallback.
- PDP delivery copy says “Free delivery in Ras Al Khaimah”, as requested by the owner. Authoritative delivery policy, coverage, fees and order totals have not changed.

The address summary follows the existing Zomato/Swiggy references in `docs/design/`. The explicit, visible guest option also follows [Baymard's guest-checkout research](https://baymard.com/research-articles/make-guest-checkout-prominent). No reference-brand visual identity is copied.

## Data and security

Additive `customers.name` and `customers.mobile` fields; no migration, backfill or index changes. Existing accounts fall back to the default (or first) saved address's contact details. Missing details are collected after verified sign-in. No passwords, contact details or session tokens are added to browser storage. Saved-point building/flat/note limits now match the existing account-address API (200/200/1000 characters), so valid older addresses can be selected without truncation.

`POST /api/v1/customers/profile` and its same-origin Next gateway require the existing authenticated session, origin/CSRF checks, customer mutation quota and a strict body of name/mobile only. Email, customer ID, role and arbitrary fields cannot be changed through it. Disabled accounts cannot update it. All identity/profile responses remain private/no-store. Payment verification, server prices, stock, quote acceptance and order idempotency retain their existing owners.

`GET /api/v1/catalog/category-artwork` returns one small artwork projection per public category, from in-stock, nonarchived public retail products. It excludes disabled/private categories and wholesale-only products. One bounded aggregation replaces per-category product requests. Next shares artwork for the existing catalogue browse window (default 300 seconds), with the products cache tag so admin product/category changes invalidate it. The response contains no prices, customer data or product descriptions. An unavailable artwork endpoint leaves category browsing usable.

Pending Stripe payments and saved cash-conversion drafts take precedence over the new sign-in presentation step. Back, cancellation, retry and uncertain-payment safeguards must continue to pass their regression tests.

## Rollout

Deploy the API additions before the web change. Earlier web versions ignore the added identity fields; the new profile form needs the authenticated profile endpoint. The artwork read degrades to category icons if the API addition is not yet available. No production deployment was performed in this task.

## Rollback

Revert this branch's changes together. The optional customer fields can remain in MongoDB; earlier code ignores them. Existing sign-in sessions, addresses, orders, public product URLs and media remain compatible. No dashboard or environment changes are required.

## Verification

Passed: `npm run typecheck`, `npm run lint`, `npm run build:foundation`, unit tests (387 passed, 3 skipped), API tests (166), full disposable-database integration suite (251), the targeted profile/catalogue/growth rerun (29), release tests (7), and all five `smoke:*` checks.

Browser coverage: 92 scoped cases across mobile shopping, customer account, storefront account, storefront, product families, checkout and Stripe. The main final run passed 91; its one remaining failure exposed the stale-flat merge when clearing a saved detail. After fixing it, all 27 checkout cases passed on a fresh production build, including the cleared-flat regression. The other 65 scoped cases passed in the main run. English/Arabic and 360/390/768/1280 (plus existing 1440px payment cases) are covered. The mobile geometry tests verify full gallery width, centered sign-in and cart/navigation clearance. Next dev MCP reported no compilation/runtime issues during local checks.

Browser tests use disposable commerce data and synthetic Google/Stripe adapters; they do not submit real orders or prove provider-owned popup/device behavior. Owned development and test servers were stopped after verification.
