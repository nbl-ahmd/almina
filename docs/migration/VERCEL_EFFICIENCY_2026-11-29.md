# Vercel usage: measurement and first reductions (29 November 2026)

Branch `claude/vercel-efficiency`, from `master` at `13f0c99` (the commit production runs). Not deployed, not merged.
No Vercel setting or plan was changed. All Vercel reads were read-only (project, deployments, observability queries,
one day of billing charges, published documentation).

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
- No price, stock, cart, checkout, account or staff response changed. Product pages stay rendered per request. The nonce
  CSP, CSRF checks and cache policies for catalogue reads are unchanged. Nothing new is asked of the Render API.

## Considered and not changed

- **Homepage and product render CPU.** A local profile of the compiled app (synthetic catalogue, 35 products) measured
  about 14 ms per warm homepage render and 10 ms per product page, mostly inside the Next.js/React server runtime, with
  no single application hot spot. Production's much higher figures may include instance start-up and real data sizes;
  that was not confirmed. A saving here needs a larger redesign.
- **Caching HTML.** Ruled out: every page carries a per-request nonce, and stock must stay fresh.
- **Environment parsing in the proxy.** About 0.2 ms per call locally; not worth a change.
- **Serving images straight from Cloudinary, or rewriting `/media` to it.** It would remove the image function (about 9% of
  CPU, a fifth of origin transfer) but moves bandwidth to Cloudinary or drops the handler's checks. Owner decision.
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

Further options, none applied (estimates, on top of this branch):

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
3. **Other crawlers, your decision.** The same rule (or `robots.txt`) can cover AhrefsBot and SERanking (SEO tools),
   Amazonbot, or PetalBot (Huawei's search engine, which may bring Gulf shoppers). Do not block Googlebot, Bingbot,
   Applebot or AI search crawlers if you want to be found there.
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
