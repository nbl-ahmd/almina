# Plan: caching storefront pages (29 November 2026)

**Status: proposal. Nothing here is implemented, and no security setting has changed.** The owner asked for the plan; each
decision below needs their approval first.

## Why pages are built on every visit

1. `proxy.ts` creates a new script nonce for each request and `app/layout.tsx` calls `connection()` so no page HTML is
   ever reused. Next.js 16.4 documents that nonce policies require per-request rendering and rule out static, incrementally
   regenerated and partially prerendered pages (`next/dist/docs/01-app/02-guides/content-security-policy.md`).
2. The HTML also differs per visitor: language comes from a cookie, the shell marks a signed-in customer, and product cards
   show the visitor's cart quantities from a cookie.

## The security choice

| Option | Effect on protection against injected script | Verdict |
| --- | --- | --- |
| A. Cached public pages allow inline scripts (`script-src 'self' 'unsafe-inline'`) | Real loss: any HTML injection on a cached page can run script. Account, checkout, cart, wholesale and admin keep the nonce policy | The only option the framework supports for cached pages today |
| B. Hash every script (`experimental.sri`) | Experimental. Covers build files; the framework's inline page data differs per page and has no supported hash header | Not workable now. Revisit with a later Next.js release |
| C. Cache pages with one fixed nonce | A published nonce protects nothing | Rejected |

With option A, product names and descriptions are staff-entered and rendered as text, which lowers but does not remove the
risk. A security review of every place that renders stored or URL content would be required first.

## What would have to change (option A)

1. Separate the public catalogue pages (home, products, brands, categories) from the private ones into route groups with
   their own layouts and headers.
2. Move language into the address (`/ar/…`), redirecting by cookie in the proxy. Existing English URLs stay; some Arabic
   addresses already exist. Needs `hreflang` and sitemap updates.
3. Read cart quantities and the signed-in hint in the browser. Expect a brief swap on product tiles.
4. Move the analytics and Google widgets off per-request nonces on those pages.
5. Cache with incremental regeneration and purge by tag: staff saves and website orders purge `catalog:products` and a new
   per-product tag.
6. Add a server-only purge call from the Render API (shared secret) after any stock change that does not pass through the
   website, such as card payment expiry. Without it, shown stock could be wrong until the cache expires. Cart, quote and
   checkout stay live and authoritative either way.
7. Tests for each purge path, both languages, headers, and that no visitor-specific content reaches a cached page.

Rough size: one to two weeks of careful work, plus the security review.

## What it would save (estimate, low confidence)

Product, home, brand and category renders are roughly half of today's Active CPU. At current traffic most product pages are
visited less than once a day, so many requests would still find nothing cached, and every release empties the cache. A guess
of 40–70% fewer renders gives roughly 0.5–1 CPU-hour a month. Cache reads and writes would be far inside the Hobby figures.

## Recommendation

Do not do this now. After the other changes, use is estimated well under 4 CPU-hours a month. Reconsider if it passes about
3 hours in a month, or if page speed for UAE shoppers (served from Singapore) becomes the priority.

## Decisions needed before any work

1. Accept inline scripts on public cached pages, or keep the nonce policy everywhere.
2. Accept Arabic pages at their own addresses.
3. How old shown stock may be if a purge call fails (for example 5 minutes).
