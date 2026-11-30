# Vercel usage: measurement and first reductions (29 November 2026)

Branch `claude/vercel-efficiency`, from `master` at `13f0c99`. Merged and deployed on 29 November 2026
([pull request 135](https://github.com/nbl-ahmd/almina/pull/135)); see the release entry in
[migration status](MIGRATION_STATUS.md). Apart from the firewall rule recorded below, no Vercel setting or plan was
changed. The measurement reads were read-only (project, deployments, observability queries, one day of billing charges,
published documentation).

## The Hobby plan is not permitted for this shop

Vercel's [Terms of Service](https://vercel.com/legal/terms), section 4 "Hobby Plan" (last updated 19 October 2026), says a
Hobby plan may only be used for personal or non-commercial use. A pharmacy that sells online is commercial use, **whatever
the usage figures are**. Keep the paid plan, or move the website to a host whose terms allow commerce. The same terms also
say Vercel may remove Hobby deployments at its discretion and may use Hobby content to train AI models (not enabled by
default on a paid Pro plan). On Hobby, exceeding a limit generally pauses the feature until 30 days have passed.

The Hobby limits are used below only as an efficiency target.

## Measured usage

Source: Vercel observability for project `almina-storefront`, UTC days. Limits from the
[Hobby plan](https://vercel.com/docs/plans/hobby) and [fair use](https://vercel.com/docs/limits/fair-use-guidelines)
pages, read on 29 November. GB means 10^9 bytes.

| Meter | Last 30 days (30 Oct–28 Nov) | Hobby limit | Share |
| --- | --- | --- | --- |
| Active CPU (functions + proxy) | 4.65 h (3.85 + 0.80) | 4 h | **116%** |
| Fast Origin Transfer (functions + proxy) | 6.92 GB (6.58 + 0.34) | 10 GB | 69% |
| Function invocations (proxy runs: 248,418 more) | 241,908 | 1,000,000 | 24% (49% with proxy runs) |
| Provisioned memory (functions) | 149 GB-h | 360 GB-h | 41% |
| CDN requests | 306,541 | 1,000,000 | 31% |
| Fast Data Transfer | 5.38 GB | 100 GB | 5% |
| Image transformations | 484 | 5,000 | 10% |

- Adding proxy CPU to function CPU and treating the total as Active CPU is the cautious reading; without the proxy the
  30-day figure is 3.85 h.
- Image cache writes and reads have no observability metric. Estimated from that billing day's cost at list price:
  about 400 writes and 140 reads a day (limits 100,000 and 300,000 a month). Incremental cache cost was negligible.
- The 30 days include a gap (4–5 November, almost no traffic), a crawler surge on `/search` (18–25 November, stopped by
  earlier merged work) and bursts of image review list reads (22–24 November, see the risks below). The fall in usage
  after 26 November is **not** a result of this branch.
- Function memory peaked at about 20 GB-h a day on 18–23 November, which would be roughly 600 GB-h a month (over the
  limit). It has been under 1.3 GB-h a day since 26 November.
- Builds: deployments are built in GitHub Actions and uploaded prebuilt. The billing day below still shows
  Build CPU Minutes (USD 0.126, the largest single line). The latest deployment spent 8.6 s in Vercel's build step.
- Billing day 25 November 08:00 to 26 November 08:00 UTC, billed cost excluding the subscription: USD 0.42, of which Build CPU Minutes 0.126, Fast Origin
  Transfer 0.093, Observability Events 0.081, Active CPU 0.051, Provisioned Memory 0.037, Function Invocations 0.016,
  Image Optimization 0.014.

## Where it goes (27–28 November, after the earlier fixes)

Per route, two days. The two days were a Friday and a Saturday.

| Cause | Active CPU | Origin transfer | Note |
| --- | --- | --- | --- |
| `/products/[slug]`, 2,405 renders | 199 s | 74 MB | **1,070 were `meta-externalagent`**; 497 carried no bot name |
| Proxy, 7,426 runs | 98 s | 9.5 MB | about 29% were product images and fixed public files |
| `/`, 219 renders | 88 s | 11 MB | about 400 ms a render |
| `/media/[...asset]`, 1,694 runs | 53 s | 34 MB | 91% of image requests missed the CDN |
| `/brands/[slug]`, 447 renders | 39 s | 11 MB | |
| `/categories/[slug]` | 20 s | 6 MB | |
| `/api/admin/[...path]`, `/api/growth/[...path]` | 31 s | 1.6 MB | offer popup: 193 campaign reads |
| Everything else | about 70 s | about 14 MB | |
| Total (functions + proxy) | about 598 s | about 160 MB | |

Other bots on product, brand and category pages in the same two days (all left alone, see the owner decisions below):
PetalBot about 330, Googlebot about 300, Amazonbot about 220, AhrefsBot at least 70, GoogleOther about 90.

## Changes

| Change | Effect | Files |
| --- | --- | --- |
| `meta-externalagent` is disallowed in `robots.txt` (product feeds stay allowed) and refused with 403 on pages | No render, no API read | `app/robots.ts`, `lib/security/search-bots.ts`, `proxy.ts` |
| Proxy matcher skips `/media/`, `dirham.svg`, `favicon-16x16.png`, maskable icons and the admin manifest | About 29% fewer proxy runs | `proxy.ts` |
| Fixed public files: `public, max-age=86400, stale-while-revalidate=604800` | Browsers stop re-asking; `dirham.svg` was `private, no-store` and downloaded on every visit | `next.config.ts` |
| Offer popup reads campaigns once per language and page load (5 minute reuse) | Fewer `/api/growth/campaigns` calls | `components/offer-popup.tsx` |

Behaviour to know about:

- Meta's [crawler documentation](https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers) describes
  `Meta-ExternalAgent` as crawling for AI model training or product indexing, and says it follows `robots.txt`. Link
  previews (`facebookexternalhit`, WhatsApp), `meta-externalfetcher`, `meta-webindexer` (Meta AI citations),
  `meta-externalads` and every search crawler are unaffected. **To undo**, empty `refusedCrawlerTokens` (this also needs
  the `robots.txt` rule removed from the `rules` array and the two smoke assertions updated).
- `/media/` requests no longer pass through the proxy. The route handler already checked path, size, query string and
  upstream response; tests now cover that it refuses on its own. A refused method now gets the framework's 405, without the
  proxy's `no-store` header. Other paths on `cdn.alminapharmacy.com` still go through the proxy and are refused there.
- A replaced logo, icon, manifest or campaign artwork file under the same name can take up to a day (and one more visit) to
  appear. Service workers and the recovery spreadsheet are not cached.
- A popup published or ended by staff reaches an already open tab within five minutes on its next navigation, or at once on
  reload.
- The first round changed no price, stock, cart, checkout, account or staff response and no catalogue cache policy (the
  second round changes browse caching, below). Product pages stay rendered per request; the nonce CSP and CSRF checks are
  unchanged; nothing new is asked of the Render API.

## Considered and not changed

- **Homepage and product render CPU.** A local profile of the compiled app (synthetic catalogue, 35 products) measured
  about 14 ms per warm homepage render and 10 ms per product page, mostly inside the Next.js/React server runtime, with
  no single application hot spot. Production's much higher figures may include instance start-up and real data sizes;
  that was not confirmed. A saving here needs a larger redesign.
- **Caching HTML.** Ruled out: every page carries a per-request nonce, and stock must stay fresh.
- **Environment parsing in the proxy.** About 0.2 ms per call locally; not worth a change.
- **Rewriting `/media` to Cloudinary at the CDN.** Rejected: such a rewrite forwards the visitor's request headers, including
  cookies, to Cloudinary. Direct picture loading was chosen instead (second round).
- **Longer sitemap or image optimiser cache.** Negligible at current volumes.
- **Staff order relay:** see the risks below. Order alerts are sensitive, so it was left alone.

## Risks that can return

- **Image review list reads.** `GET /api/admin/image-review` was called 6,649, 8,575 and 4,163 times on 22, 23 and
  24 November, in daytime bursts of up to about 1,300 an hour, almost all answered 200. They stopped after 14:00 UTC on
  24 November, before the next day's image review change was committed, so no fix can be credited. The screen's own code
  does not explain the volume (that Tuesday had 61 saved decisions and 74 publication reads), so it may be a script or
  automation paging through the queue; **the caller was not identified**. At about 38 ms of CPU a call (estimate), 4,000
  to 8,500 calls every day would add about 1.3–2.7 CPU-hours and, at the low end, about 1.2 GB of origin transfer a month.
  **Removed by retiring the pipeline** (below): the website now refuses these paths without calling the API.
- **Staff order relay.** The memory spike coincides with live order updates going through the website's relay route (about
  230 s of CPU on 23 November, under 1 s on 24 November, after the direct stream was introduced). A staff browser that
  cannot reach the API directly falls back to the relay and stays there until the page is reloaded.

## Projected monthly use

Daily figure × 30. "Weekend" is **measured** on 27–28 November. "Weekday" is **estimated** from Tuesday 24 November after
removing `/search` (since stopped), the image review list reads (cause unknown, see above) and the order relay. "After" is
**estimated** for both; nothing here was measured on Vercel with this branch.

| Meter (limit) | Weekend now | Weekend after | Weekday now (est.) | Weekday after (est.) |
| --- | --- | --- | --- | --- |
| Active CPU (4 h) | 2.49 h, 62% | 1.9 h, 48% | 3.6 h, 90% | 3.0 h, 75% |
| Fast Origin Transfer (10 GB) | 2.4 GB, 24% | 1.8 GB, 18% | 2.6 GB, 26% | 2.0 GB, 20% |
| Function invocations (1 M) | 102k, 10% | 85k, 9% | not estimated | |
| — including proxy runs | 213k, 21% | 147k, 15% | | |
| CDN requests (1 M) | 169k, 17% | about 145k | | |
| Fast Data Transfer (100 GB) | 2.7 GB, 3% | about 2.2 GB | | |
| Provisioned memory (360 GB-h) | 19, 5% | about 17 | | |
| Image transformations (5,000) | about 375 (484 over 30 days) | unchanged | | |

How "after" was worked out (per day, weekend):

- Crawler: 535 product renders × 83 ms plus about 20 brand and category renders = 46 s CPU; 17 MB origin transfer. Once it
  obeys `robots.txt`, its proxy runs also stop (about 7 s). Until then the refusal still costs one proxy run each.
- Matcher: 1,082 proxy runs × 13 ms average = 14 s CPU, 1.4 MB. Image runs may cost less than the average.
- Weekday: the same crawler saving (its weekday volume is assumed equal) and 1,448 excluded proxy runs.
- CDN requests assume about half of repeat public-file requests are now answered by the browser. The popup saving is not
  counted.

CPU is the tightest meter. Traffic growth of about a third on weekdays or another crawler surge would take it past the
Hobby figure even after these changes. The analytics branch is not included in these figures.

## Staying under 4 CPU-hours

- **The 4.65 hours is history.** It is the 30 days to 28 November and includes the crawler surge on `/search` and heavy
  days before the earlier fixes. Measured since: 292 s of CPU on 27 November and 305 s on 28 November (about 2.5 hours a
  month), and about 110 s in the first ten hours of 29 November. At about 300 s a day the rolling 30-day figure would fall
  under 4 hours around 13 December without any change, and some days sooner with this branch (estimate).
- **Image review was not the current cause.** About 19,400 list reads on 22–24 November are an estimated 0.2 of the 4.65
  hours; from 25 to 29 November there were about 50 image review requests.
- **What is left is mostly automation.** The owner reports no customers yet. On 27–28 November, of the page requests on
  `/`, products, brands and categories that carried no bot name, only 115 of about 860 in the largest 15 countries came
  from the United Arab Emirates (United States 335, Finland 75, China 67, France 66, Singapore 64, Brazil 46). Country is
  not proof of a bot. Each such render costs CPU because pages cannot be cached under the per-request nonce.

Further options at the time (estimates, on top of the first round; both were then taken up in the second round below):

| Option | About, per month | Cost or risk |
| --- | --- | --- |
| Challenge non-browser traffic on page routes (Bot Protection or a firewall rule, dashboard) | 0.6 h | A challenge breaks anything automated that it reaches. See the exclusions below |
| Also refuse PetalBot, Amazonbot, AhrefsBot and SERanking (code) | 0.25 h | Loses Huawei search, Amazon and SEO tool coverage |

With both, the estimate is about 1.0 hour at weekend volume and 2.1 at weekday volume.

Any challenge must be limited to page routes. Exclude `/media/` and `/cdn/` (WhatsApp fetches poster and product images,
and Merchant fetches images), `/feeds/`, `/robots.txt`, the sitemaps, and the deploy workflow's
`smoke-production.mjs` check, which requests pages without a browser and would fail the deployment. Vercel says verified
bots such as Googlebot are not challenged by its managed ruleset; whether every link preview and feed fetcher counts as
verified was not checked. Run in log mode first and read what it would have challenged.

## Image review pipeline retired

At the owner's request, because its work (linking existing Cloudinary photos to catalogue products) is finished.

- Removed: the console screen and menu entry, the website gateway rules, the API routes, domain modules, publication
  worker and wake-up, shared contracts, the `media:review:*` and `dev:image-review` scripts, and their tests.
  `/admin/image-review` is now a 404. A regression test covers the refusal in the console, gateway and API.
- **Kept: all data.** No collection, record, index or image was deleted or changed. Products keep their photos and
  photo credits. The five `image_review_*` index definitions were dropped from the index plan; applying the plan never
  drops an existing index. Approvals that were never published stay in the database and are no longer reachable in the
  console. Whether any existed was not checked.
- This part changes the API, so it takes effect there only after a Render deployment. Either side can deploy first.
  `IMAGE_REVIEW_ENABLED` and `IMAGE_REVIEW_HOSTED_PUBLICATION` on Render are no longer read and can be removed.
- To restore, revert the retirement commit and deploy both.
- Checked locally after removal: typecheck, lint, build, unit (370 tests: 367 passed, 3 skipped), release tests, the five
  smoke checks, API tests (166 passed), database integration tests (240 passed) and the whole Playwright suite (258
  passed). The production index tool only creates indexes and never drops one.

## Second round (29 November, owner's instructions)

The owner asked for further optimisation and caching, said customers are only in the United Arab Emirates, asked to block
unnecessary heavy crawlers and to move heavy website functions to Render, and answered: challenge non-UAE page visits now;
put Cloudflare in front of images, or load them directly from Cloudinary for now; and write a page-caching plan.

### Changes

| Change | Effect | Files |
| --- | --- | --- |
| Crawlers also refused: GPTBot, ClaudeBot, CCBot, Bytespider, PetalBot, Amazonbot, AhrefsBot, SemrushBot, MJ12bot, DotBot, SERankingBacklinksBot, DataForSeoBot, BLEXBot (with `meta-externalagent`) | No renders for them. Google, Bing, Apple, DuckDuckGo, AI search and user fetches, and link previews are unaffected | `search-bots.ts`, `robots.ts` |
| Vulnerability-scanner paths (`/wp-login.php`, `/.env` …) get a short 404 from the proxy | No not-found page render | `search-bots.ts`, `proxy.ts` |
| Shop pages load product pictures from `res.cloudinary.com` | Those requests no longer reach Vercel | `image-delivery.ts`, `product-image.tsx` |
| Fewer responsive picture sizes (8 instead of 11) | Fewer distinct variants | `next.config.ts` |
| Price formatters created once; product records without family fields parsed once | Less render CPU | `money.ts`, `currency-amount.tsx`, `model.ts` |
| Browse lists, shared searches and published content reused for 5 minutes (was 1) | Fewer API calls | `cache-policy.ts` |
| Categories and banners reused for 10 minutes (was 1) | Fewer background refreshes | `cache-policy.ts` |
| Website orders, card payment start and cancel, and staff order edits or cancellations purge browse lists at once | Stock on cards follows orders | `checkout.ts`, `gateway-policy.ts` |

**Caching of price and stock, explicitly:** browse cards and shared searches may be up to **5 minutes** old for changes that
do not pass through the website (for example an expired card payment released by the API). Staff product saves, imports,
order edits and cancellations, and website orders purge them at once. Scheduled campaigns can start or end up to 5 minutes
late. Product pages, cart, quote, checkout, store status, account and staff reads are **never** cached.
`CATALOG_CACHE_SECONDS` would override the 5 minutes; it was not set in Vercel when checked on 29 November.

Pictures: `/media/` on `alminapharmacy.com` and `cdn.alminapharmacy.com` keeps working, and metadata, structured data,
sitemaps, feeds and messages keep those branded addresses. Only the `<img>` addresses on shop pages changed, which may
affect image search ranking for a while. Cloudinary now serves what Vercel's cache used to (about 0.6 GB a month at most,
estimate); **check the Cloudinary plan's allowance**. `/media/` already missed the Vercel cache 91% of the time, so
Cloudinary was serving most of these.

Checked on 29 November: each of the eight widths returns a WebP picture from Cloudinary; in pages rendered from recorded
catalogue data no picture address pointed at `/media`. Campaign and banner artwork and the logo still go through Vercel's
image optimiser, which reads Cloudinary directly (its transformations were 484 of 5,000 in 30 days).

**Cloudflare was not set up.** The domain's DNS is on Vercel (`ns1.vercel-dns.com`) and no Cloudflare account is
connected. To add it later, create a Cloudflare Worker or move the DNS, then change `storefrontImageBase` and allow that
address in the proxy's `img-src` and `next.config.ts`. Cloudinary sends `Cache-Control: private`, so Cloudflare must be
told to cache regardless.

### Measured and considered

- Local render CPU with recorded public catalogue data (400 renders a page, same machine): homepage 33.7 → 29.6 ms,
  category 22.2 → 21.1 ms, product 14.2 → 13.8 ms, brand 10.2 → 10.0 ms. Small differences are within run-to-run noise.
  Page HTML grew 1–2% because picture addresses are longer. Most render time is inside React and Next.js.
- **Moving website functions to Render: not done.** All `/api/*` gateways together were about 15 s of CPU a day, against
  about 165 s for page renders. They are the sign-in and CSRF boundary; moving them would need cross-site cookies and a new
  CORS design. The Render service is on the **free plan** (Singapore), which sleeps when idle and has limited bandwidth.
  The one heavy function, `/media`, is mostly avoided by the Cloudinary change instead. The free plan is a production risk
  worth reviewing on its own.
- **Caching product details: not done.** Each product is visited less than once a day on average, so a short cache would
  almost never be hit, and a long one would show stale stock. Delivery policy, reviews and other shared reads were already
  cached.
- **Longer caching of public API responses and sitemaps: not done.** Under 0.05 CPU-hours a month at this volume.
- Function region: Vercel `sin1` matches the Render API's Singapore region; left unchanged.
- Cached whole pages: see [the plan](PAGE_CACHING_PLAN_2026-11-29.md). Not implemented.

### Firewall challenge: applied and checked

Live since 29 November 2026, 15:15 UTC, added by the owner in the dashboard as the custom rule `bot blocker` (the
Vercel connector could not: 403, no permission). It does not depend on this branch being deployed. Action
**Challenge**, with all four conditions (AND):

1. Environment equals `production`
2. Country does not equal `United Arab Emirates`
3. Request path does **not** match expression:
   `^/(?:api|_next|_vercel|\.well-known|admin|media|cdn|feeds|sitemaps)(?:/|$)|\.(?:png|jpe?g|webp|avif|svg|ico|js|css|json|webmanifest|txt|xml|xlsx|woff2?|map)$`
4. User agent does **not** match expression:
   `(?:Googlebot|Google-InspectionTool|Storebot-Google|AdsBot-Google|Mediapartners-Google|GoogleOther|APIs-Google|Google-Read-Aloud|Google-PageRenderer|FeedFetcher-Google|Google-Site-Verification|Chrome-Lighthouse|bingbot|BingPreview|adidxbot|Applebot|DuckDuckBot|DuckAssistBot|OAI-SearchBot|ChatGPT-User|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|meta-webindexer|meta-externalfetcher|facebookexternalhit|facebookcatalog|WhatsApp|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|SkypeUriPreview|Pinterestbot)|^node$`

The dashboard rejected an earlier user agent pattern that began with `(?i)`, so names are now matched with their exact
capitals. Both patterns were checked in JavaScript only (38 user agents to let through, 11 to challenge, 13 paths).
`^node$` lets the deploy workflow's check through: Node 24.21.0 sends exactly that user agent. A search of the
repository found no server code that requests website pages. Anyone copying one of the listed names gets the behaviour of
today. To undo, disable the rule.

**Checked on the live site from outside the UAE** (read-only), after reading the active configuration back:

- Challenged (429, `x-vercel-mitigated: challenge`): home page with a browser or `curl` user agent, the product list and
  one product page with a browser user agent, and home with `meta-externalagent`, GPTBot or `node-fetch`.
- Answered normally: home with Googlebot, bingbot, Storebot-Google, Google-InspectionTool, AdsBot-Google, Applebot,
  OAI-SearchBot, facebookexternalhit, WhatsApp, TelegramBot, Slackbot, LinkedInBot and `node`; one product page with
  WhatsApp.
- Not challenged for `curl`: `/robots.txt`, `/sitemap.xml`, a product sitemap, `/api/customer/options`, a product image
  on both hosts, a script file, favicon, logo, manifest, service worker, the currency symbol, `/admin`, and the feed path
  `/feeds/google.xml` (it answered 404; whether feeds are meant to be on was not checked).
- `smoke-production.mjs` passed.
- A real browser passed the check by itself within a few seconds, then loaded the product list and moved to a product page
  without another check or console errors.

After the release, the in-app browser was challenged again during a later visit: a page change answered 429, the full
page then passed the check and loaded.

Not checked: that a visitor inside the UAE sees no check (the live condition reads "country does not equal AE"), and the
effect on Active CPU.

### Projected after both rounds (estimates, per month)

| | Weekend volume | Weekday volume |
| --- | --- | --- |
| Today (measured weekend, estimated weekday) | 2.5 h | 3.6 h |
| This branch deployed | about 1.4 h | about 2.4 h |
| With the firewall challenge as well | about 0.9 h | about 1.9 h |

Assumes about 31 s of CPU a day from the extra crawlers and their proxy runs, about 22 s a day from pictures leaving
`/media`, about 5% of page render CPU from the code changes, and about 0.5 h a month from challenged visits. Pictures also
remove about 0.45 GB of origin transfer and 0.5 GB of data transfer a month. None of this is measured on Vercel.

Checked locally after the second round: typecheck, lint, build, unit (372 tests: 369 passed, 3 skipped), release tests,
the five smoke checks (now covering the direct picture address, scanner paths and the cache purge after a website order),
API tests (166 passed) and the whole Playwright suite (258 passed). The database integration tests were not rerun; no API
code changed in this round. The browser tests replace external pictures with placeholders.

## Local before and after

**Measured locally**: compiled builds of `13f0c99` (before) and this branch (after), synthetic catalogue, no production
access.

| Check | Before | After |
| --- | --- | --- |
| `dirham.svg`, maskable icon, admin manifest | `private, no-store`, with proxy CSP | `public, max-age=86400, stale-while-revalidate=604800`, proxy not run |
| Logo, favicon, web manifest | `public, max-age=0` | `public, max-age=86400, stale-while-revalidate=604800` |
| Proxy runs for `/media/…` and the listed public files | yes | no (matcher test over every file in `public/`) |
| `meta-externalagent` on a product page | 200, 92,923 bytes uncompressed, 3 catalogue reads | 403, 44 bytes, no reads |
| Campaign reads while visiting five storefront pages in one tab | 5 | 1 |
| Invalid `/media` variant | 404 `no-store` | 404 `no-store` (from the route handler) |
| 23 image and dot-segment paths (`/media/../admin`, encoded forms) | status, CSP and cache headers recorded | identical |

Paths that normalise to a page still run the proxy and carry the nonce CSP. The local server does not tell host names
apart, so the media host's isolation is covered by the unit and matcher tests only; check it after deploy.

Checks on this branch: `npm run typecheck`, `npm run lint`, `npm run test:unit` (379 tests: 376 passed, 3 skipped), `npm run test:release`,
`npm run build:foundation`, `smoke:foundation`, `smoke:api`, `smoke:storefront`, `smoke:seo`, `smoke:catalog-cache`, and the
whole Playwright suite (261 passed). The suite ran before the last change, a `robots.txt` line allowing product
feeds; after it the build, the other checks and 44 storefront, campaign, admin and search browser tests were run again. A trial merge with the analytics branch (`claude/analytics-posthog`, pull request 134,
at `538f1ed`) had no conflicts; the combined result was not built or tested. `test:api` and `test:integration` were not run
(no API code changed).

## Dashboard settings for the owner

None of these were changed.

1. **Plan:** stay on a paid plan (see the terms above).
2. **Firewall custom rule** (Project → Firewall): deny when the user agent contains `meta-externalagent` and the path is
   not `/robots.txt` and does not start with `/feeds/`. Vercel documents that denied traffic incurs no CDN requests or data transfer, so this removes the
   remaining proxy run. Add it after the deployment is verified.
3. **Other crawlers:** AhrefsBot, SERanking, Amazonbot, PetalBot and others are now refused in code (second round). To
   allow one again, remove its name from `refusedCrawlerTokens`.
4. **AI Bots and Bot Protection managed rulesets:** use "log" first, with the exclusions under "Staying under 4
   CPU-hours". Denying all AI bots would also block AI search crawlers.
5. **Spend management:** set a budget and alert.
6. **Observability Plus:** it billed about USD 0.08 on the 25–26 November billing day. Turn it off if you do not use it; note that it provides
   the 30-day history used here.
7. **Build machine:** choose Standard for this project; the site is already built in GitHub Actions.
8. **Deploy less often.** Cached function responses are keyed by deployment
   ([cache keys](https://vercel.com/docs/caching/cdn-cache/purge)), so every release empties the `/media` cache; there
   were many releases a day on 24–26 November. Optimised images are usually preserved.
9. **Function region:** the deployment runs in `sin1`. Check it matches the Render API's region (not checked).

## Verify after deploy

With the firewall challenge live, requests from outside the UAE to pages are challenged (429) before they reach the
app, unless the user agent is one the rule lets through.

1. `curl -I https://alminapharmacy.com/currency/dirham.svg` shows `max-age=86400` and no `content-security-policy`.
2. A product page returns 403 to `curl -A meta-externalagent/1.1`, and 200 to `facebookexternalhit/1.1` and a browser.
   `robots.txt` lists the new rule. Share a product link in WhatsApp and check the preview.
3. A product image on `cdn.alminapharmacy.com` loads twice with `x-vercel-cache: HIT` the second time;
   `https://cdn.alminapharmacy.com/admin` is still 404, and so is
   `curl --path-as-is https://cdn.alminapharmacy.com/media/../admin`.
4. Staff console installs and shows notifications as before.
5. After one full weekday and one weekend day, compare Active CPU, proxy runs, origin transfer and requests by
   `meta-externalagent` with the tables above.

## Rollback

Revert the branch's commits and deploy the previous builds. No data or schema change. The image review retirement is its
own commit and is the only part that changes the API; it can be reverted alone.

## Not verified

Production behaviour of any change, whether Meta's crawler obeys the new rule quickly, how Vercel's meter counts proxy CPU
and runs against Hobby, image cache reads and writes beyond one billing day, the cause of the high homepage CPU in
production, what made the image review reads, whether unpublished image approvals remained, the effect of any further option, and the
Render API's region.
