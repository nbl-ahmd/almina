# Public page caching, phase 1 spike: `/about` (2026-12-06)

Stacked on PR 166 (Lighthouse work, which holds `PUBLIC_PAGE_CACHING_PLAN_2026-12-06.md`). Off by default: nothing changes
unless `PUBLIC_PAGE_CACHE=1` is set **at build time**. Rollback: unset it and redeploy (the internal twin then has no route in front of it).

## Design
- **One root layout per route group.** The old shared `app/layout.tsx` called `connection()` and read headers, so no page under it could be static.
  Now `(admin)`, `(wholesale)`, `(storefront)` and `(unmatched)` each render `DynamicRoot` (same `connection()`, same `<html lang>` rule as before),
  and `(public)/edge/[locale]` is a root layout that never reads the request. No URL changes. Cross-root navigation is a full page load
  (cost to weigh as more public pages join; `/about` links to `/products`, `/contact`).
- **404s.** `app/not-found.tsx` cannot exist without a root layout. Unmatched URLs hit `(unmatched)/[...unmatched]` which calls `notFound()` and renders the same
  storefront 404 shell (`components/not-found-shell.tsx`); admin and wholesale `notFound()` use the same shell. This avoids the experimental `globalNotFound`.
- **Locale key.** `next.config` `rewrites().beforeFiles` maps `/about` to `/edge/ar/about` when cookie `almina_lang=ar`, else `/edge/en/about`.
  Only that cookie is read. `getLocale()` returns the path locale (`next/root-params`) when present, so shared components need no changes.
  Rewrites run after the proxy and the proxy does not run again for the rewritten path. `/edge/*` hit directly returns 404 from the proxy.
- **CSP.** For cached paths the proxy emits `script-src 'self' 'unsafe-inline'` (no nonce, no `strict-dynamic`, which would disable `unsafe-inline`),
  `style-src 'self'` plus the two existing Sonner hashes (the built page has no `<style>` elements), every other directive unchanged. It strips any caller `x-nonce`
  and CSP request header and does not set `Cache-Control: private, no-store`, so Next's `s-maxage=300, stale-while-revalidate` applies. All other paths keep the nonce policy.
- **Fails loudly.** The twin page has `dynamic = 'error'`: a `cookies()`/`headers()` read anywhere under it breaks the build (it did, until `getLocale` and `StructuredData` were fixed).
- **Not built ahead.** `generateStaticParams` returns `[]`: a build-time render could bake an unreachable API (empty menu) in for the whole window. Each locale renders once from live data on first request.
- **Purge.** The built page carries tags `storefront:growth`, `catalog:categories`, `catalog:products` (from the layout's profile, menu and popup reads), so the existing `revalidateTag(..., {expire: 0})` calls reach it.
  The per-path purge tests are phase 3/4 work; here only the tag attachment was observed (`.next/server/app/edge/en/about.meta`).

## Verified (local `next start`, fixture API)
- `/about`: `x-nextjs-cache: HIT`, `Cache-Control: s-maxage=300, stale-while-revalidate=31535700`, no `Set-Cookie`, TTFB about 4-6 ms warm
  (a per-request page like `/contact` on the same fixture: about 21 ms; `/cart`: about 200 ms; real production TTFB is about 240 ms with a live API, not re-measured).
- Smoke (`scripts/tooling/smoke-storefront.mjs`, now with `PUBLIC_PAGE_CACHE=1`): policy shape, unchanged directives, no nonce in HTML, identical HTML for two visitors,
  `ar` cookie gives `lang="ar" dir="rtl"`, cart/session cookies change nothing, query string served by the same twin, `/edge/*` is 404, `/cart` keeps nonce + `no-store`. Passes.
- Browser load of `/about`: hydrates, no CSP violation.
- `npm run test:unit`: 456 pass, 3 skipped. Web typecheck passes.

## Not verified / known gaps
- **No Vercel preview**: `x-vercel-cache: HIT`, and that the CDN keys the rewritten path per locale (rather than the public URL), are inferred from Vercel's documented behaviour, not observed. Check on a preview before enabling in production.
- **Guest hint**: the shared page cannot render `data-customer-session`, so for a guest the client asks `/api/customer/me` and logs one 401 console error (seen). Phase 2 must supply the hint another way.
- **Degraded data is cached**: `Navigation` and the shell swallow API failures (`.catch(() => [])`), so an outage during a revalidation caches an empty menu for up to 300 s. Cached routes should throw instead so Next keeps the last good copy (phase 2).
- Playwright specs could not run in this worktree (`backend/node_modules` missing). Root `tsc` and `eslint` report errors in files this change does not touch (`tests/hero-preload.test.ts`, `components/coupon-field.tsx`).
- Lighthouse/PSI not run for this spike (the chrome-devtools browser was held by another session); no score claims.
- Unprefixed `/ar/*` storefront routes are separate and untouched.

## Phase 2 (request-free shell for the public group)
- **Session hint**: server sets a readable `almina_cs=1` cookie (no credential) from `/api/customer/*` when a session is created or proven, and clears it at sign-out, on a 401 with a session, or when it is stale. Shared pages have no `data-customer-session`, so `renderedAsGuest()` reads that cookie; without it the visitor is a guest and no `/api/customer/*` request (and no 401 console error) happens. Signed-in visitors whose session predates the cookie look like guests on shared pages until a cart, checkout or account page reads their session and sets it.
- **Cart state**: `cartQuantities()` returns an empty map on shared pages (locale in the path), so tiles never read the cart cookie there. The stepper appears after hydration for products already in the cart. **Layout shift of that swap is not yet measured**; check it in phase 3 when product tiles first appear on a shared page.
- **Outage behaviour**: `strict` shell, menu and popup feed make a failed catalogue read fail the render instead of being cached as an empty menu. Verified: cold cache + API down gives 500 and nothing is stored. A failed revalidation of a warm entry keeping the old copy is Next's documented behaviour, not tested here.
- Tests: `tests/public-cache.test.ts` (flag, rewrites, method/path rules, hint cookie), smoke checks for the hint cookie.

## Phase 3a (policy pages, brands index, categories index)
Cached twins now exist for `/privacy`, `/terms`, `/returns`, `/shipping`, `/brands` and `/categories` (in addition to `/about`). `/brands/[slug]` and `/categories/[slug]` are **not** included: they list products with price and stock, take about 15 query keys, redirect while keeping the query, and resolve unknown slugs; they are phase 3b.
- **One definition per route** (`cachedPublicRoutes` in `lib/public-cache.ts`): the path and the query keys that change its output. The next.config rewrite (`missing` conditions) and the proxy's policy (`isCachedPublicRequest`) both derive from it, so a request that renders per request never gets the shared CSP/headers. `/categories?group=` (the rail's selection) stays on the per-request page; tracking keys (`utm_*`, `fbclid`) share the twin. Unit-tested for agreement.
- **Page bodies are shared components** (`components/*-page.tsx`); the per-request route and the twin render the same markup. Twins pass `strict`, so a failed read (brands list, brand pages, category artwork, taxonomy, shipping policy) fails the render rather than caching "No brands to show" or a missing fee table. A missing resource (404) still reads as absent. Verified with `scripts/tooling/smoke-public-cache.mjs`: after a purge with the API down the page returns 500 and stores nothing; on recovery it shows the real page.
- **Gate**: the cache is on only while `CATALOG_CACHE_SECONDS` is not 0 (those reads are `no-store`, which a `dynamic = 'error'` page cannot tolerate). Build-time and runtime values must agree.
- **Metadata**: a junk query (`?foo=1`) used to be `noindex`; on a twin it shares the clean page (canonical is the clean URL either way). Tracking keys were never noindex. Content keys still go to the per-request page with the old metadata.
- **Purge proof**: built twins carry `storefront:growth`, `catalog:categories` and `catalog:products` (read from each `.meta`). Every admin mutation that can change them calls `revalidateTag` with one of those (`catalogMutationTags`, order checkout, growth POST, `/api/catalog/revalidate`); `tests/public-cache.test.ts` asserts the mapping and `smoke:public-cache` proves the sequence end to end: page serves from cache until purge, refused purges (no session, foreign origin) change nothing, a purge shows the change on the next request, and the new copy is cached again.
- **Measured locally** (fixture API, compiled build, median of 15): `/categories` cached 4.8 ms vs 11.1 ms for the same page per request (`?group=`); `/brands` 3.1 ms; `/privacy` 3.8 ms. Not a production number; production TTFB was not re-measured.
- **Before phase 3b** (open): ISR emits `stale-while-revalidate`, which `cache-policy.ts` deliberately avoids so a quiet page cannot show hours-old stock — decide how to bound it (`expireTime`) before price/stock tiles go on a cached page. Per-slug ISR of unknown slugs is unbounded storage, and brand slugs trigger searches. `missingCategory` keeps the query on redirect. Check what `assistedPage` reads on the brand 404. Measure the cart-stepper swap for layout shift (the brands index shows no `AddToCart`).
- Not verified: Vercel CDN behaviour (preview needed), Playwright, Lighthouse/PSI.
