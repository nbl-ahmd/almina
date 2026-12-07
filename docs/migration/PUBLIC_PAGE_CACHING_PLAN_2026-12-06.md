# Making public storefront pages cacheable: audit and plan (2026-12-06)

Status: audit only. Nothing here is implemented. Part of the Lighthouse work (PR 166).

## Today
Every storefront page is rendered on the server per request (`cache-control: private, no-store`, `x-vercel-cache: MISS`).
Measured on production: TTFB about 240 ms; the home document is 435 KB. Data reads are already cached in short windows
(`windowedReadPolicy`), so the per-request cost is rendering, not the API.

## What forces per-request rendering (found in `apps/web/src`)
1. `app/layout.tsx` calls `await connection()` on purpose: a fresh CSP nonce per render, "HTML must never be shared from a cache".
2. `proxy.ts` builds a per-request nonce CSP (`script-src 'nonce-…' 'strict-dynamic'`) and sets `Cache-Control: private, no-store` on every page.
3. `lib/server/i18n.ts` reads the locale cookie; `(storefront)/layout.tsx` and `not-found.tsx` read the customer-session cookie for `data-customer-session`.
4. `lib/server/cart-quantities.ts` (used by product cards) and `cart/page.tsx` read the cart cookie.
5. `components/structured-data.tsx` and several pages read `x-nonce` from headers.
6. Prices and stock are shown in the HTML. AGENTS.md: inventory-sensitive and user-specific data stay dynamic unless a deliberate caching design says otherwise.

## Why it is not a quick switch
- A shared HTML copy cannot carry a per-request nonce. The alternative is Next's experimental SRI hash CSP
  (`experimental.sri`, docs: `content-security-policy.md`). It is experimental, and our inline scripts and `style-src-attr` need
  checking under it. The smoke test currently asserts nonce-only scripts and styles.
- Even with SRI, points 3 to 5 each make a route dynamic. Locale, session hint and cart state would have to move to the client
  (or to path-based locale, which `/ar` already is) and render after load.
- Cached product HTML can show a stale price or stock. A short window with on-demand purge (the content tags already exist) would be needed,
  with the checkout still validating on the server (it already does).

## Phased plan (each step independently shippable and reversible)
0. (done here) Reduce what each request costs: smaller HTML and hydration, no schema library on the client, earlier hero image.
1. Spike on a branch: enable `experimental.sri` with a hash-based CSP on one low-risk route (`/about`), confirm inline scripts and styles work, run the smoke test, and measure.
2. Move the session hint and cart quantities to the client for public pages; make locale come from the path only (cookie redirect stays in the proxy).
3. Drop `connection()` for the public route group; keep `private, no-store` for account, cart, checkout, search and admin.
4. Static + revalidate (for example 60 s) for brands, category listings, policy pages; purge with the existing catalogue tags when staff save.
5. Home and product pages last, only with a stock/price freshness decision from the owner.

## Decision needed from the owner
Accept a short staleness window (60 to 300 s) for prices and stock on listings and product pages, with checkout always authoritative?
