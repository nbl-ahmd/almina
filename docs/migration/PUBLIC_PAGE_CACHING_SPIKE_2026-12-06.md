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

## Phase 3b (category listings and brand pages)
`/categories/:slug` and `/brands/:slug` now have cached twins. Answers to the questions left open after 3a:
- **Unknown addresses cannot grow the cache.** The proxy serves a twin only for an address the catalogue has: it keeps the category and brand addresses in memory for a minute (`lib/public-cache-known.ts`, three API reads, bounded by a 1.5 s timeout) and sets a request header (`x-almina-edge`) that the rewrite rules require; the proxy always sets or deletes it, so a caller cannot supply it (smoke-tested). Anything else (unknown, hidden, pharmacist-only, non-canonical, `/ar/...`) renders per request exactly as before. A false "known" costs one stored 404 per address; a false "unknown" only loses caching. If the API cannot be read, nothing is served from a twin (the last good answer is kept for 15 minutes).
- **Query keys.** The 15 keys `CatalogList` reads (`page`, `q`, `sort`, `brand`, filters, price range, ...) keep the request on the per-request page; tracking keys share the twin. Rewrite (`missing`) and proxy follow one definition and are unit-tested to agree. Redirects (`missingCategory`, canonical `permanentRedirect`) never happen on a twin: it is reached only for canonical known addresses, and anything else is a plain not-found.
- **Staleness with price and stock tiles.** ISR's default `stale-while-revalidate` (about a year) is bounded by `expireTime: 360` (set only while the page cache is on), and the slug twins use `revalidate = 60`. Staff saves and orders placed through the website purge the product tag at once (end-to-end smoke below). Without a purge, a CDN may serve a page up to about 6 minutes old, and its data can be up to the existing 5-minute browse window older still when it regenerates (so roughly 11 minutes at worst); that is the existing browse-cache design plus one page layer, and it only applies to changes not made through the website.
- **Shared reads.** A twin cannot use the live reads, so `getCategory`, `getProductById` and the category resolver take a `shared` flag (browse window, purged by the category/product tags). Cart, checkout and the product page keep their live reads; checkout still recalculates prices and stock on the server.
- **Strict.** Campaign strips, category tree and artwork, hidden-category check, brand searches (`searchUnavailable` now throws) and selected-product reads fail the render instead of caching a partial page.
- **Verified** (`smoke:storefront`, `smoke:public-cache`, unit): a known category is served from its twin in both languages with the shared CSP and no nonce, cookie or per-visitor markup; `?sort`, `?page`, `?q`, `?inStock` stay per request with the nonce policy; unknown addresses and a spoofed marker header stay per request; a price change shows on the cached category listing and brand page only after the product purge; an unknown category is never stored; an outage stores nothing and recovers.
- **Cart stepper swap** (shared tiles render "Add" and swap to the stepper after hydration): the control row is `position: absolute` in a zero-height container, so replacing the 40 x 40 button with the 80 x 34 stepper cannot move other content. Measured geometry in the browser; not exercised end to end because the fixture's add-to-cart did not register in this environment, so no layout-shift trace was recorded.
- **Not verified**: Vercel CDN keying, `x-vercel-cache`, and `expireTime` behaviour on a CDN; Playwright; Lighthouse/PSI; production TTFB; behaviour of the proxy's address check under production traffic (first request per instance waits for up to three API reads).

## Phase 4a: the home page

**What changed.** `/` is now edge-cacheable. Its content lives in `components/home-page.tsx`; the storefront route is a thin wrapper
and `app/(public)/edge/[locale]/page.tsx` is the cacheable twin (`dynamic = 'error'`, `revalidate = 60`). `?preview=layout` is a
content query key, so a preview request never reaches the twin and keeps the nonce policy. Every shelf read is strict on a shared
render (`lib/server/shared-render.ts`: `tolerant`, `settled`), so a failed read fails the render instead of caching an empty shelf.
The 300 ms hero preload race is skipped on shared renders.

**Freshness.** The home page carries all three tags (categories, products, growth). A price or stock change purges
`catalog:products`; `smoke:public-cache` shows 40 → 55 → 40 only after the purge, and a failed read stores nothing. Checkout does not
read from the page: the request body carries only product ids and quantities (`tests/checkout-ux.test.ts`), and the server rejects
client price, total, fee, VAT, discount and stock fields (`tests/commerce.test.ts`, "modified price, total ... never reach the
database").

**Shared-page script policy.** Shared pages carry neither a nonce nor `'strict-dynamic'` (either makes browsers ignore
`'unsafe-inline'`), so their policy lists script hosts explicitly (`lib/security/script-policy.ts`): `www.googletagmanager.com` when
GA4 is configured, and `apis.google.com`, `www.google.com`, `www.gstatic.com` on the home page when the merchant widget is enabled.
Caveat: the widget host list is an assumption about which scripts the widget loads. In a local browser check the GTM script loaded
and an ungated gstatic script was blocked as designed; the real widget and the GA4 consent flow were not exercised. Check the browser
console for CSP violations on the first production deploy.

**Phase 1 regressions fixed on this stack.** The home title lost its ` | Al Mina Pharmacy` suffix (the page shares a segment with the
root layout, so the title template does not apply; it is now absolute), and `getLocale` threw inside Server Actions (it now falls back
to the cookie).

**Measured locally (not production).** Home p95 about 7 ms cached against about 20 ms before. Vercel CDN keying, `x-vercel-cache`,
Lighthouse/PSI and production TTFB are not verified.

### Uncached home page: reads start together (2026-12-24)

A visitor who finds no stored copy (after a purge, a release, or the `expireTime` bound) waits for the whole render. Measured live
after 400 s without a visit, one run, both languages requested at the same moment (so under double load): 8.3 s English, 7.4 s
Arabic, then 0.3 s once stored. Vercel's own 75th percentile for this render is about 4.0 s, the more typical figure. Vercel sends a `103` first, so browser
`TTFB` readings stay low on these visits; read `FCP`/`LCP` instead.

The render had three waves: campaigns, then the built-in shelves, then each staff-made product shelf from the published layout. All
reads now start at once (`homeReads` and `customShelves` in `components/home-page.tsx`), and the campaigns read is shared with the
shell. Output, tags and freshness bounds are unchanged. Synthetic API (170 ms content, 500 ms lists, 900 ms searches), one staff-made
shelf, empty cache: 2.05 s to 1.13 s. With the API answering only two requests at a time: 6.7 s to 6.3 s, so on a busy API the total
work (13 list and search reads) still decides. `smoke:public-cache` checks that a staff-made shelf does not wait for the others.

## Phase 4b preconditions: who writes price and stock (audit, 2026-12-07)

Product pages show price, stock and availability, so every writer must purge `catalog:products` before they are cached. Today only
the Next.js layer purges: the admin gateway (`catalogMutationTags`), `/api/catalog/revalidate`, checkout start/cancel, growth POST.
Anything the API does on its own, or any write that does not pass through the gateway, leaves a cached page stale until its
`revalidate` (60 s) and the `expireTime` bound (360 s).

| Writer | Reaches a purge today? |
| --- | --- |
| Admin product create/edit/publish/visibility, media commit, catalog import commit/rollback, enrichment apply (`updateProductInventory`, `import.ts`) | Yes, via the gateway tags |
| Order cancel/edit by staff (restock) | Yes (`orders/:id`) |
| Shopper checkout start and cancel (stock decrement/restore) | Yes (`checkout.ts`) |
| Stripe expiry and refund restock (`payments/stripe.ts:133`, run by `stripeReconciler` and the webhook inside the API process) | **Now yes, once configured.** After the restock commits the API sends a signed purge (`apps/api/src/modules/catalog/storefront-purge.ts`). Without `CATALOG_PURGE_SECRET` it sends nothing and the 60 s bound applies. |
| Catalogue quality fixes, recovery commit, taxonomy moves (`quality.ts`, `recovery/catalog.ts`, `taxonomy.ts`) | Yes. The only quality write is GTIN-from-barcode (`products/gtin-from-barcode`, in the gateway list); it touches neither price nor stock. Recovery commit and taxonomy are in the list. |
| Order creation outside the web checkout (`orders/commerce.ts:220`) | Callers: web checkout and Stripe start (purge), Stripe's API-side attempt creation (follows a web start), and **wholesale checkout, which did not purge: fixed here** (`app/api/wholesale/[...path]/route.ts`, guarded by a test) |
| Branch stock (`delivery/service.ts`, `branch_inventory`) | Not applicable: storefront catalogue reads do not use branch stock |
| `scripts/` backfills and tooling | No, and they run outside the app; each needs a documented manual purge |
| Legacy Express (`backend/`) | It is the host that mounts the same API modules (`backend/commerce/dist/service.cjs` is a bundle of them); `routes/products.js` has no write routes of its own. Admin writes reach it through the gateway. A direct API client with an admin session (a script, curl) bypasses the gateway and purges nothing; use `/api/catalog/revalidate` afterwards. |

**Decisions needed before 4b**
1. How the API purges on its own writes (Stripe reconciler, quality fixes, non-web order paths): a signed call to the web
   revalidate endpoint, or accept the `revalidate = 60` bound for those cases and document it.
2. Product known set: `/api/v1/catalog/sitemap?kind=products` pages at up to 1000 items per page with a cursor; load all pages
   in the proxy's known-address refresh (slower cadence than the 60 s used for categories), and unit-test that every address
   equals `productHref(product)`.
3. The product route redirects non-canonical slugs (`resolveProductRoute`); on the twin that must be not-found, with the proxy
   gate only sending canonical addresses.
4. Reviews, shipping policy, variants and recommendations need strict reads on shared renders; SaveProduct, ReminderSignup and
   RecordProductView need the session hint and no guest 401 calls.
5. Expected hit rate: every order purges the global products tag, so the whole product catalogue regenerates after each order.
   Measure before promising a gain.

### Signed purge from the API (decision: signed call)

`POST /api/catalog/revalidate` also accepts a request signed with `CATALOG_PURGE_SECRET`: headers `x-almina-purge-timestamp` and
`x-almina-purge-signature` (hex HMAC-SHA256 of `timestamp.body`). It is limited to `products` and `categories`, refuses requests older than
five minutes and secrets shorter than 32 characters, and a replay only refreshes a cache. The admin cookie path is unchanged.
**Deployment step (not done here):** set the same random value as `CATALOG_PURGE_SECRET` on the API and the web host; until then the API
sends nothing. Only the Stripe restock calls it so far; the other API-side writers listed above still need a call or a test each.
Covered by `tests/public-cache.test.ts` and `smoke:public-cache` (wrong signature, stale signature and growth are refused; a valid one refreshes the home page).

## Phase 4b: product pages

**What changed.** `/products/:slug` is cacheable from a twin at `/edge/[locale]/products/[slug]` (`dynamic = 'error'`, `revalidate = 60`).
The page lives in `components/product-page.tsx`; the storefront route is a thin wrapper. On a shared render the product, variants
and recommendations are read through the browse window (tag `catalog:products`) and reviews, the shipping policy and the category
tree are strict, so a failed or unreadable read fails the render (Next keeps the last good copy) instead of storing "not found" or an
empty section.

**Which addresses use the twin.** Only a product's canonical address: the proxy loads the sitemap's product list
(`/api/v1/catalog/sitemap?kind=products`, up to 60 pages of 1000, 6 s budget), builds each path with `productPath(name, productId)`
(the function the page uses for its own address; `tests/public-cache.test.ts` checks the equivalence), and keeps it for ten
minutes (an hour as a fallback if a refresh fails). A new, renamed, unlisted or made-up address renders per request exactly as
before, including the redirect to the canonical address with its query string. A product removed since the last refresh renders a
not-found page from the twin (cached at most a minute, and cleared by the next product purge). The refresh runs inside the proxy,
so each server instance reads the whole list about every ten minutes. A request never waits for that refresh while a list it
can use exists (the refresh is handed to `event.waitUntil`); only the first request on a fresh instance waits, bounded to six
seconds. The catalogue size decides the cost, so check the sitemap page count before enabling this in production.

**Deviation from the earlier plan.** The plan said redirects become not-found on the twin. A twin can only meet a non-canonical
address while the known list is stale after a rename. A not-found would be wrong there, and a cached redirect was tried and
rejected: an ISR redirect leaves the browser two `Location` headers (`a, a`). So the twin renders the product at the stale address
(its canonical link already names the right one) and never redirects; the per-request redirect resumes once the list refreshes.
A replaced (archived) product's redirect is likewise not issued from a twin, because such an address is not in the list.

**Client components.** `SaveProduct` uses the session hint (no guest 401); `ReminderSignup` makes one public GET
(`/api/growth/reminder-options`); `RecordProductView` is local storage only; `AddToCart` takes stock as a display prop and
checkout is unchanged (the request carries only ids and quantities; the server recomputes price, stock and totals).

**Freshness.** `smoke:public-cache` shows a product page keep its price and stock until a purge, refresh on a products purge and on
a signed purge, never store an unlisted product, and fail rather than store on an outage. Every order purges the global products
tag, so after each order the next visit to any cached product page regenerates it; the hit rate depends on order frequency and
has not been measured.

**Not verified.** Vercel CDN behaviour, production TTFB and PSI, the proxy's refresh cost at the real catalogue size, and the
checkout path against a real database (checkout correctness rests on the existing unit tests).

## Production baseline before enabling the cache (PageSpeed Insights, mobile, one run each, 7 December 2026)

| Page | Score | FCP | LCP | TBT | CLS | Root document |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | 0.79 | 0.9 s | 3.3 s | 250 ms | 0 | 3,410 ms |
| A product page (`/products/body-builder-creatine-monohydrate-100servings-unflavoured-5000mg--PD7146`) | 0.83 | 0.9 s | 4.3 s | 70 ms | 0 | 190 ms |

One run per page, so expect noise (the home page's 3.4 s root document next to a 0.9 s FCP suggests a cold or slow first hit). Take
the "after" numbers the same way, several runs each, once the cache is enabled in production.

## Production enablement (2026-12-07)

**Switched on.** Vercel production env: `PUBLIC_PAGE_CACHE=1` (plain, build-time) and `CATALOG_PURGE_SECRET` (sensitive). Render API (`almina-api`): the same `CATALOG_PURGE_SECRET`. Web deployed first so the verifier was ready before the API signed purges.

**How it was deployed.** Production is built only by `.github/workflows/deploy-vercel-web.yml` (`vercel build --prod`, then `deploy --prebuilt`). Redeploying through the Vercel API (redeploy or git source) does not work: a redeploy reuses the old build output without the flag, and a git-source build gets `NEXT_PUBLIC_VERCEL_*` system variables that the strict config check rejects. Use `gh workflow run deploy-vercel-web.yml -f commit=<sha>`.

**Verified live (curl, user agent `node`).** `/`, `/about`, `/categories`, `/brands`, a brand, a category and a product page return `public` and `x-vercel-cache: HIT` on the second request. `/cart` and `/account` stay `private, no-store`. Cached pages carry the host-list CSP; private pages keep the nonce CSP. Signed purge: valid signature 200, bad signature 401. No console errors on the home page.

**Not verified.** An API-originated purge (needs a real order restock); GTM/GA4 and the Google widget under the shared CSP after consent (the widget host list is an assumption); hit rate (every order purges the global products tag); PSI "after" numbers; sitemap refresh cost per instance at full catalogue size.

**Rollback.** Remove `PUBLIC_PAGE_CACHE` from Vercel production and run the deploy workflow for the current master commit (the flag is read at build). Faster: promote the previous production deployment in Vercel. `CATALOG_PURGE_SECRET` can stay; the API's purge is best-effort and harmless with the flag off. To rotate: change it on Vercel, run the workflow, then change it on Render.

**Secret handling.** The first value was discarded and replaced; the current value appeared in the working session's transcript, so rotate it once on both hosts if that transcript is not private.
