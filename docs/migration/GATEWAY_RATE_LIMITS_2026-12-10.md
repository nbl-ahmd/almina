# Rate limits behind the web gateway — 10 December 2026

Status: **superseded.** This was an unfinished first attempt (branch `claude/pensive-borg-c546c0`, a signed `x-almina-gateway` token with
a shared secret on both hosts). It was never merged. The problem it describes was fixed differently in `ef8378e4` and is documented in
[API_QUOTA_2026-12-11.md](API_QUOTA_2026-12-11.md). Kept for the production evidence below and for the design alternatives.

## Cause

The web app on Vercel calls the public API from its own servers. The API limits by connecting address, so every
shopper, staff member and crawler reaching it through the website shared one allowance per Vercel egress address:
120 requests a minute on `/api/v1`, 100 on search, 120 and 240 on the retained `/api`, 10 sign-ins per 15 minutes.

## Production evidence (Render and Vercel logs, read only)

- The API logged bursts of `429` on 4, 6, 7 and 9 December: about 100 refused requests since the service moved on
  26 November. The log carries no route or address.
- 9 December 15:38–15:39 UTC: something walked `/brands/*` pages one after another. The API answered a run of 404s, then
  429s, and Vercel logged `Search unavailable` and `Content service unavailable` while rendering `/brands/telfast`,
  `/brands/loratin` and others on alminapharmacy.com.
- This undercounts. The retained `/api` limiters (catalogue, admin, sign-in) log nothing when they refuse.

## Browser test

`tests/e2e/coupons.spec.ts` fails the same way at `19cb76ff`, so it is not new. In 16 seconds it sends 138 `/api/v1`
requests from one loopback address, about 90 of them the web servers' own anonymous content reads (the test turns
the storefront cache off, so production sends fewer per page).

## Fix

The web app signs who a call is for (`x-almina-gateway`, HMAC-SHA256 with a secret only the two servers hold):

- An uncached call for one visitor carries that visitor's address, taken only on Vercel and only from `x-real-ip`, the
  header Vercel's `ipAddress()` helper reads. The token expires after two minutes. The API applies the usual limits to that address.
  Without a single valid address (or off Vercel) the call goes unsigned.
- A cached or shared read carries a constant "web server" token, so Next's cache keys stay stable. It has ten times one
  client's read allowance, in a bucket separate from every visitor. Sign-in gets no larger allowance.
- Anything unsigned, badly signed or expired is limited by connecting address, exactly as before. A plain
  forwarded-address header is never trusted.
- With the variable set, each web server process logs one `web_gateway` line with its state (`per_visitor`,
  `shared_reads_only_not_on_vercel` or `secret_too_short`), never the secret or an address.

Code: `packages/config/src/gateway.ts`, `apps/api/src/http/caller.ts`, `apps/web/src/lib/server/api-caller.ts`.
Tests: `tests/gateway-identity.test.ts`, including a check that every web module calling the API sends the header.

## What the passing browser test does and does not show

The test servers are not on Vercel, so visitor calls go unsigned and only the web servers' shared reads carry the
web-server token. The coupon test passes because those reads leave the bucket the test uses; lowering the tenfold
allowance too far would fail it again. The 9 December failure (shared brand-page reads) is addressed by the same allowance.

Per-visitor limits were also exercised through the real built web app and API, with the checkout test server
temporarily marked `VERCEL=1`, on `/api/customer/options` (limit 120 a minute):

- One `x-real-ip`, 121 requests: 120 succeeded and the last got `429`; a new address then succeeded.
- A different `x-real-ip` on each of 130 requests: all succeeded. Nothing replaces the header locally, so on production
  this result would mean it can be spoofed.
- No `x-real-ip`: limited by connecting address, as before.

Not verified: that Vercel replaces a client's `x-real-ip` (rollout step 4).

## Verification (local, 10 December)

- Typecheck, lint, 520 unit tests (3 skipped), 185 API tests and 280 integration tests pass.
- All 325 browser tests pass.
- Built with and without a synthetic secret, with and without `PUBLIC_PAGE_CACHE=1`: identical route tables.
- With a secret and `VERCEL=1`: the catalogue-cache, public-cache and SEO smoke checks pass.

## Rollout

1. Merge and deploy the API (Render) and the web app (Vercel). Without the secret both behave as before.
2. Generate a value (`openssl rand -base64 48`). Set `WEB_GATEWAY_SECRET` on the Render API service.
   Fewer than 32 characters switches the handoff off (the API logs `web_gateway_secret_ignored`).
3. Set the same value on the Vercel project (Production, not `NEXT_PUBLIC_`) and redeploy. Order is not critical: each
   side ignores what it cannot verify. Cached reads are refetched once, because the header joins their cache key.
4. Confirm the handoff is live and a visitor cannot choose its own address (Vercel's docs do not say outright that a
   client's `x-real-ip` is replaced). Optionally do this first on a Preview deployment with the variable set for Preview only.
   - The Vercel logs must show `web_gateway` with state `per_visitor`.
   - From one machine, send 121 quick `GET /api/customer/options` requests, each with a different made-up `x-real-ip`.
     The first 120 must return `200` and the last `429`. All `200` means the header can be spoofed: remove the variable
     from Vercel. A `429` or firewall challenge earlier proves nothing; see `VERCEL_EFFICIENCY_2026-11-29.md`.
   - Straight afterwards the same request from a second network (a phone off Wi-Fi) must return `200`. A `429` there means
     the API is not verifying the token, usually because the two values differ.
5. Check that API `429` lines stop appearing in bursts, and that sign-in, checkout and the admin work.

Rollback: remove the variable from either host and redeploy it.

## Decisions for the owner

- The web server's tenfold read allowance (`webServerAllowance`) is a judgement, not a measurement.
- Shared page renders are not limited per visitor. Page-level abuse protection belongs at the Vercel firewall.

## Not covered

- Images the Vercel image optimiser or the `/cdn` compatibility route fetches from the API are unsigned.
- Shoppers behind one carrier address still share a visitor allowance, as with any per-address limit.
- Limits are held in memory per API instance, as before.
- Follow-up: log retained `/api` limiter refusals, so they can be seen.
