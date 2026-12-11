# Plan: admin on `admin.alminapharmacy.com` (10 December 2026)

Status (11 December 2026): **Live at `short`.** `https://admin.alminapharmacy.com` serves the admin with short addresses;
`alminapharmacy.com/admin` still works for staff. The API (back on `almina-of4b` the same day) allows the new
origin. Not yet done: signed-in checks on the new address, `moved` (at night, pharmacy closed) and, weeks later, `closed`. See "Going live".

## Goal
| | Today | Finished |
|---|---|---|
| Admin address | `alminapharmacy.com/admin/orders` | `admin.alminapharmacy.com/orders` |
| Shop domain | Serves the admin | No admin pages or admin requests |

Administrators and branch logins use the same admin host; the account decides what each one sees.

One repository, one web app, one Vercel project. The folders under `app/(admin)/admin/` do not move. No database or
schema changes. A separate admin app in this repository is reconsidered only if admin releases disrupt the shop, another
team takes over the admin, or releases and access rules must be fully independent. It would also need a secured way for
the admin to refresh the shop's cache (today `revalidateTag` in `app/api/admin/[...path]/route.ts`).

## Why
`/admin` is not a weakness by itself. Shop pages and the admin share one browser origin, so a script injected into a shop
page could act as a signed-in staff member. Cached shop pages allow inline scripts. The `__Host-` session cookie is bound
to one host, so a separate host closes that path. This does not speed anything up.

## Rule for every stage: local first, deploy only when it is right
1. Make the change on a branch and run it locally. Nothing is merged or deployed while it is being built. Merging to
   `master` may deploy, so do not merge early.
2. While a stage is being built, run `npm run check:quick -- <browser specs for the area changed>` (about 5 minutes).
   Add tests for the new host rules and origin checks. **Before any production deploy, `npm run check:ship` must pass**
   on the exact commit being shipped: the quick checks plus integration tests, every browser test, the admin specs again
   on the second address, and the SEO check (about an hour). Owner's decision of 10 December 2026: this long run comes
   after the stages are built, when the migration is ready to ship.
3. Test both hosts by hand locally, for example `localhost` as the shop and `admin.localhost` as the admin (confirm in
   Stage 1 that sign-in cookies work this way in the browsers used).
4. Go through the stage's checklist. Deploy only when every item passes and the shop, checkout, account and wholesale
   still behave as before. A failed or skipped item blocks the deploy.
5. After deploying, repeat the checklist on the live site before starting the next stage.

Local testing cannot cover the real domain, DNS, certificate, Vercel firewall or push on staff phones. Check those on the
live new host in Stage 1, while the old address still works for everyone.

## Stages (each one ships on its own, in this order)

### Stage 1. Add the new host; both addresses work
Paths still include `/admin`: `admin.alminapharmacy.com/admin/orders`.
1. Add an `ADMIN_ORIGIN` web setting, defaulting to `WEB_ORIGIN`. The API already reads `ADMIN_ORIGIN` for staff emails
   (`backend/server.js`); leave it unset until Stage 4.
2. Add the new origin to the API's allowed origins (`AUTH_ALLOWED_ORIGINS` and the legacy backend's list).
3. Accept the admin origin in the origin checks of:
   - `app/api/admin/[...path]/route.ts`
   - `app/api/admin/events/ticket/route.ts`
   - `app/api/growth/[...path]/route.ts`, **admin targets only**; shop targets stay on `WEB_ORIGIN`
4. Find every other admin-only request and server action (for example `lib/server/admin/reporting.ts`).
5. Check direct browser connections: the live order stream to the API, and picture uploads to Cloudinary.
6. After local checks pass: add the domain in Vercel and DNS, then deploy.

#### Stage 1 as built (10 December 2026)
- Web setting `ADMIN_ORIGIN`; unset, it equals `WEB_ORIGIN`. It must be an HTTPS origin outside development, and a wrong
  value stops the web app from starting, as a wrong `WEB_ORIGIN` does.
- Accepted from either address: `api/admin/*`, the live-order ticket, admin growth paths, admin wholesale paths and
  `api/marketing/*` (the last two were not in the list above). Shop routes still accept `WEB_ORIGIN` only.
- Requests the web server sends to the API still carry `WEB_ORIGIN`, so server pages and reports needed no change.
- Pages served on the admin host send `X-Robots-Tag: noindex, nofollow` (brought forward from Stage 4, because the host
  serves the whole shop until then).
- Opening a shop page on the admin host (View storefront, a brand's View page, a saved shop link) redirects to the shop.
  Only whole-page visits move. Wholesale invitation links are now built from `WEB_ORIGIN`. Running the admin browser tests
  against the second address found this: shop actions such as accepting an invitation are refused there by design.
  Stage 3's short addresses must be matched before this redirect.
- The API needs no code change: its allowed origins come from `AUTH_ALLOWED_ORIGINS` (live stream and socket).

Deploy order, each step needing the owner's go-ahead. The settings come before the domain, so the new host is protected
from its first request.
1. Merge with `ADMIN_ORIGIN` unset. Behaviour does not change, except wholesale invitation links, which are built from
   `WEB_ORIGIN`. Check the shop and the admin.
2. Vercel: set `ADMIN_ORIGIN=https://admin.alminapharmacy.com` for production and redeploy. **Open the shop home page at
   once**: the setting is read on every request, so a wrong value (not an exact HTTPS origin) breaks every page, the shop
   included. Roll back by removing the variable and redeploying.
3. Render (API): append `https://admin.alminapharmacy.com` (no trailing slash) to the **end** of `AUTH_ALLOWED_ORIGINS`;
   the first entry is a fallback address for customer emails. **Count the entries first.** The API refuses to start, taking
   checkout and the admin down, if the list has more than 10, a duplicate, or anything that is not an exact origin. Watch
   the restart. Leave the API's `ADMIN_ORIGIN` unset.
4. Vercel: add the domain `admin.alminapharmacy.com` to the web project, then the DNS record it asks for.
5. On the live site:
   - sign in on both addresses, check the "Live" order indicator and save one harmless change;
   - upload one picture on the new host (picture storage was simulated in every local test);
   - open a shop page on the admin host and confirm it lands on the shop without looping (tested only on a local server);
   - confirm the Vercel firewall does not challenge staff on the new host.

Until Stage 3, the bare address `admin.alminapharmacy.com/` goes to the shop: staff need `/admin`.

Local testing used `localhost` against `127.0.0.1` for sign-in and admin work, and `shop.localhost` against
`admin.localhost` (requests with a set Host header) for the redirect. The full browser suite, which includes
`tests/e2e/admin-host.spec.ts`, runs by hand or locally; pull request checks run a storefront subset only.

### Stage 2. Make everything work on the new host
Test the whole checklist below on `admin.alminapharmacy.com` and fix what fails (locally first). Only you or a test
account use the new host; staff stay on the old address. Nothing is removed yet.

#### Stage 2 as built, local part (10 December 2026)
- `E2E_ADMIN_HOST=second` runs the admin browser specs on the second address; their shopper steps stay on the shop.
- Fixed: the homepage draft preview. It was redirected to the shop, where there is no staff session, so it showed the
  live page. `/?preview=layout` is now served on the admin host.
- Staff email and push-notification links still open the old address until Stage 4.
- The admin manifest and notification worker use relative paths, so they need no change before Stage 3.
- The coupons browser test failure was fixed on `master` (pull request 203) and merged here on 11 December.

### Stage 3. Remove `/admin` from the new host
Staff have not moved yet, so the old shop-domain addresses (`/admin/...`) must keep working at the same time.
1. In `proxy.ts`, on the admin host only, rewrite `/orders` to the `/admin/orders` page, and `/` to `/admin`. Leave
   `/api/...`, `/_next/...` and static files alone. The shop also has `/search` and `/wholesale`, so the rule must depend
   on the host. Check `next.config.ts` redirects and rewrites for conflicts.
2. Make admin links depend on the host: short on the admin host, `/admin/...` on the shop host. This covers menus and
   links (`components/admin/shell.tsx`, `lib/admin/policy.ts`, `lib/admin/redirects.ts` and others) and sign-in
   redirects. Push, notification, email and WhatsApp links switch to the short form at Stage 4. API paths such as
   `/api/admin/...` do **not** change.
3. Installed app and notifications on the new host:
   - `public/admin/worker.js` can only control addresses under `/admin/`. Short addresses need it allowed at `/`
     (served from the root, or with a `Service-Worker-Allowed: /` header).
   - `public/service-worker.js` at the root belongs to the shop. The admin host must not serve or register it by mistake.
   - Give the new host a manifest with start address and scope without `/admin`.
4. Redirect `admin.alminapharmacy.com/admin/...` to the short address and keep that redirect.
5. Run the whole checklist again, including installing the app and receiving a notification on a real phone.

### Stage 4. Move staff
Staff move once, straight to the final addresses.
1. Set `ADMIN_ORIGIN`, so emails, WhatsApp and notification links point to the new host in the short form.
2. In `proxy.ts`, on the admin host allow only admin pages, admin requests and the files they need; send `noindex`.
3. On the shop host, redirect `/admin/...` pages (and the legacy admin addresses) to the matching short address with a
   temporary redirect, and return 404 for `/api/admin/...` and `/api/growth/admin/...`. **Until this is done there is no
   security gain.**
4. Put this behind one environment setting so it can be turned off without a code change.

Tell branches beforehand and switch outside busy hours.

### Stage 5. Remove the admin from the shop domain completely
After a few weeks, `alminapharmacy.com/admin/...` returns "not found" instead of redirecting.

### Afterwards: sign-in hardening
These do not depend on the move and can be brought forward at any time. The move does not replace them.
- **Two-step sign-in.** No second factor exists today. Authenticator app or passkeys, required for administrators first,
  with recovery codes and an audited reset by another administrator. Each branch has one login of its own, which several
  people may use: decide how branches sign in before requiring it of them. Needs its own design.
- **Login limit per visitor.** The web gateway (`lib/server/admin/gateway.ts`) forwards no client address, so the API's
  limit (`apps/api/src/modules/auth/sessions.ts`) sees Vercel's servers for sign-ins through the site. Add a limit at the
  Vercel firewall (check current rules first), or pass the address with proof that it came from the web app. Never trust
  a plain forwarded header: the API is public.

## Stages 3 to 5 as built (10 December 2026)
One web setting, `ADMIN_HOST_MODE`, applies on top of `ADMIN_ORIGIN`. A value other than `shared` without a separate
`ADMIN_ORIGIN` fails the build. Changing it needs a redeploy, not a code change.

| Value | Stage | Admin address | Shop address |
|---|---|---|---|
| unset or `shared` | 1, 2 | admin under `/admin`; shop pages go to the shop | unchanged |
| `short` | 3 | `/orders`, `/login`, `/`; `/admin/...` redirects to the short form | unchanged |
| `moved` | 4 | admin pages, admin requests and their files only | `/admin/...` redirects across; admin requests are 404 |
| `closed` | 5 | as `moved` | `/admin/...` is 404 |

- From `moved`, staff changes are accepted only from the admin address, whatever path is used.
- The routing rules are in `apps/web/src/lib/security/admin-origin.ts` (tested in `tests/admin-origin.test.ts` and
  `tests/e2e/admin-host.spec.ts`). Admin code writes `/admin/...` and uses `components/admin/link.tsx` and
  `useAdminPaths()`; links to the shop from the admin use `shop()`.
- The admin address has its own manifest and registers the notification worker for the whole host. The header rules for
  that are matched by the host name `admin.<domain>`, so the admin address must start with `admin.`.
- No API code changed. Staff email links keep the `/admin/orders/...` form and arrive through the redirect.
- The homepage draft preview still renders a shop page on the admin address. Links clicked inside it may open admin
  screens. Moving it under `/admin/...` would remove both oddities.
- A device that keeps the old installed app may still get a plain "new activity" notification; remove that app.

## Going live (each step needs the owner's go-ahead)
0. Done 11 December: `master` merged in and the checks run on the result. Merging the pull request deploys the web app
   (`deploy-vercel-web.yml`) and the API. After a Vercel setting changes, redeploy with
   `gh workflow run deploy-vercel-web.yml -f commit=<master commit>`.
   `WEB_API_SHARED_SECRET` (pull request 204) is separate from this plan and does not limit staff sign-in per visitor.
1. Stage 1 deploy steps 1 to 5 above (`ADMIN_HOST_MODE` unset), then the Stage 2 live checks.
2. Vercel: `ADMIN_HOST_MODE=short`, redeploy. **Open `https://admin.alminapharmacy.com/` at once** and confirm it reaches
   sign-in without a redirect loop (a local server looped when it listened on a different name than it was visited by,
   so check this on the real host). Then the whole checklist, including installing the app and a notification on a phone.
3. Tell branches. Vercel: `ADMIN_HOST_MODE=moved`, redeploy. Render (API): `ADMIN_ORIGIN=https://admin.alminapharmacy.com`
   so staff emails point there. Everyone signs in again, installs the app and turns notifications on.
4. Weeks later: `ADMIN_HOST_MODE=closed`.

Rollback at any step: set `ADMIN_HOST_MODE` back one value (`short` makes the shop address work again) and redeploy.
Keep `ADMIN_ORIGIN` set. Staff sign in again on the address they move back to.

## Checklist (stages 1 to 4)
- Sign in, sign out, sign out everywhere; administrator, staff and branch accounts.
- Order list, order status change, receipts, live alerts and the new-order sound.
- Product save shows on the shop; campaign, coupon, delivery and home-layout screens save.
- Picture uploads and CSV imports.
- Push notifications and installing the admin app on phones and desktops.
- Staff order email links, and old saved bookmarks.
- Shop, checkout, account and wholesale are unaffected.
- From stage 4: `/api/admin/...` on the shop host returns 404.

## Staff impact
Once, at Stage 4: everyone signs in again, installs the admin app from the new address and turns notifications on again
(these belong to the old origin). Remove the old installed app so it is not used by mistake. Confirm each branch receives
a test notification and hears the new-order sound.

## Rollback
- Stages 1 to 3: redeploy the previous release if needed. Staff are still on the old address, which keeps working.
- Stage 4: set `ADMIN_HOST_MODE=short`, so `/admin` works on the shop host again. Staff sign in again
  and may need to turn notifications back on. Links already sent in the short form still open on the admin host.
- Stage 5: turn the redirect back on.

## Estimate
About 3–6 working days for stages 1 to 4, not counting waiting time between stages or the sign-in hardening.

## Open questions
- How do branch logins handle two-step sign-in?
- Should wholesale (`/wholesale`) stay on the shop host? This plan assumes yes.
- Is an extra gate (VPN, identity proxy, IP allow list) wanted? Only practical with fixed branch internet addresses.
