# Plan: admin on `admin.alminapharmacy.com` (10 December 2026)

Status: **proposed, nothing implemented**. Estimates and the file list come from reading the code, not from a trial run.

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
2. Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:api`, `npm run test:security`,
   `npm run build:foundation` and `npm run test:e2e:smoke` (with `AL_MINA_ISOLATED_BUILD=1`). Add tests for the new
   host rules and origin checks.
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

### Stage 2. Make everything work on the new host
Test the whole checklist below on `admin.alminapharmacy.com` and fix what fails (locally first). Only you or a test
account use the new host; staff stay on the old address. Nothing is removed yet.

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
- Stage 4: turn the setting off and unset `ADMIN_ORIGIN`, so `/admin` works on the shop host again. Staff sign in again
  and may need to turn notifications back on. Links already sent in the short form still open on the admin host.
- Stage 5: turn the redirect back on.

## Estimate
About 3–6 working days for stages 1 to 4, not counting waiting time between stages or the sign-in hardening.

## Open questions
- How do branch logins handle two-step sign-in?
- Should wholesale (`/wholesale`) stay on the shop host? This plan assumes yes.
- Is an extra gate (VPN, identity proxy, IP allow list) wanted? Only practical with fixed branch internet addresses.
