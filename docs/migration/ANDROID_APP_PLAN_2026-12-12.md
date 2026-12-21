# Android admin app (Capacitor shell) - implementation plan

Written 2026-12-12. Companion documents:

- [Release checklist](ANDROID_APP_RELEASE_CHECKLIST.md) - how to build, sign, test and publish a new APK.
- [Staff device setup](ANDROID_APP_STAFF_SETUP.md) - what staff do on each phone or tablet.

This file is the single source for the project. Tick boxes as work lands and add a line to the **Progress log** at the end, so any
session can resume exactly where the last one stopped. Do not start a phase before the previous phase's exit checks pass.

---

## 1. Goal

A small Android app for the pharmacy's staff (phones and tablets first) that:

1. Opens the existing admin at `https://admin.alminapharmacy.com` inside a native shell. The admin website stays the only place
   screens, roles and order logic live.
2. Rings a **loud, long, custom-sound alarm** for new orders, even with the app closed or the screen off (like Talabat's
   restaurant app), repeating until the order is confirmed.
3. Shows an **alarm health** view (is each device alive, allowed to ring, up to date).
4. Tells staff when a **new app version** exists and lets them download it (basic option, no Google Play).

Out of scope for this plan (decided later, after the POS device is chosen): printer support, card payments, kiosk mode, the
HP80 or Sunmi specifics, iOS, a Play Store listing, silent or managed updates, over-the-air native updates.

## 2. Decisions already made (do not reopen without the owner)

| # | Decision | Reason |
|---|---|---|
| D1 | **Capacitor** wraps the live admin site (`server.url`), no bundled copy of the site | One source of screens; fixes ship instantly with the website |
| D2 | **Phone/tablet first.** POS devices (HP80, Sunmi) come later as a small extra step | Device not finalised yet |
| D3 | **Basic updates**: version check in the admin, banner "Update now", staff download the APK and tap Install | Internal tool, few devices, no Google Play fee |
| D4 | **No Google Play** for now. APK is signed and installed directly | Cost, and not needed for an internal tool |
| D5 | **No silent or over-the-air native updates.** Live-update products (Capgo, Appflow) are not used | They only replace web code, which already updates automatically |
| D6 | **FCM (Firebase Cloud Messaging)** for push on the app, **alongside** existing Web Push. Web Push is not removed or changed | Native alarms need FCM; the web path remains the fallback |
| D7 | Alarm = **high-importance notification channel with a custom sound**, plus a **server-side repeat** (re-send every 45-60 s while any order is unconfirmed) | Android does not loop a notification sound; the repeat is simpler and more reliable than a looping foreground service |
| D8 | Lock-screen **privacy**: notification text says "New order" with a count, never customer names or details | It shows on a locked, shared device |
| D9 | **Never break the storefront or current web admin.** Every server change is additive, flag-gated and off by default; app bugs cannot affect other services (section 3) | Production system with real orders |
| D10 | **Repository: this repo**, in a folder that is **outside the npm workspaces** (section 3.2) | Shared contracts and one PR for both sides, without touching root installs |

Open choices that need the owner before the phase that uses them are marked **[ASK]** in the phases below.

## 3. Isolation rules (read before writing any code)

The aim: a bug in the Android app, its build, or the new server code must not be able to stop the storefront, the web admin, orders,
stock, Web Push, e-mail, or WhatsApp.

### 3.1 Server changes are additive and switched off by default

- New feature flags, all default **off** and read at start: `ANDROID_APP_ENABLED` (device registration, banner, health view),
  `FCM_ENABLED` (sending to devices), `ORDER_ALARM_REPEAT_ENABLED` (repeat and escalation). Setting these on Render is the **owner's**
  step; the code merges safely with all of them unset.
- Missing `FCM_*` credentials means the FCM sender does nothing and logs once. It must never throw into the order or push worker.
- FCM sends run **per device with their own receipts**. A failed or slow FCM send must never mark a Web Push job failed, delay it,
  or block order creation or confirmation. Wrap every FCM call with a short timeout and catch everything.
- **Do not touch the `users` collection's existing push fields** (`pushSubscriptions`, `subscription`). Devices live in a **new
  collection** `staff_devices` (section 5). Expand only; no migration of existing documents, nothing removed.
- Existing routes, response shapes, cookies and the order/stock code are **not changed**. New routes only.
- No change to checkout, pricing, inventory, tax, order creation, cancellation or order numbering. If a phase seems to need one, stop and
  ask the owner.
- The repeat rule only **re-sends notifications**. It never changes an order's state.

### 3.2 The Android project lives outside the npm workspaces

The root `package.json` has `workspaces: ["apps/*", "packages/*"]`, and Render and Vercel install from the root lockfile. Adding Capacitor
and Android tooling inside a workspace would change the root lockfile, install heavy packages for the API and web builds, and run
the app through the root lint, typecheck and `--workspaces` scripts.

So:

- Create the project at **`mobile/android-admin/`** (not under `apps/`), with **its own `package.json` and `package-lock.json`**.
  It is not listed in the root `workspaces`, and the root `package.json` and `package-lock.json` must **not change** in any
  Android-only PR (check with `git diff --stat` before each push).
- Nothing in `apps/*` or `packages/*` imports from `mobile/`. The shell does not import shared packages.
- Add `mobile/**` to the root eslint ignore list and confirm root `npm run lint`, `npm run typecheck` and `npm run build:foundation`
  are unchanged and still pass.
- Commit the generated native project (`mobile/android-admin/android/`) but **not** build output, keystores, `google-services.json`
  with real values (see 3.4), `local.properties`, `.gradle/`, or `build/`. Update `.gitignore`.
- **Render builds from `master`.** Every master commit redeploys the API (about 2 minutes of restart), including Android-only commits.
  **[ASK / owner step]** In Render (SPMB account, service `almina`) set **Build Filters -> Ignored Paths** to `mobile/**` and `docs/**`
  so Android-only and docs-only pushes do not redeploy the API. Until that is set, merge such PRs **after the pharmacy closes**.
  Vercel's deploy workflow also runs on every master push; an Android-only commit leaves the website output unchanged.
- CI: `scripts/tooling/ci-changes.mts` already treats `docs/` and `.md` as no-runtime. A `mobile/` change still falls into full CI by
  design. Do not weaken it. Add a separate, optional `mobile` CI job later if useful; it must not be a required check for web or API PRs.

### 3.3 The shell can only load the admin

- `server.url = https://admin.alminapharmacy.com`; `server.allowNavigation` limited to that host (and nothing else); cleartext off;
  mixed content blocked; WebView debugging off in release builds; `android:allowBackup="false"`.
- The shell appends a user-agent token (`appendUserAgent: "AlminaAndroid/<version>"`) so the website can recognise it. The website must
  behave identically for every other browser.
- Everything the website does for the app is **progressive enhancement**: if the app token is absent, nothing changes. The existing PWA,
  web alarm and Web Push keep working in Chrome as the fallback.

### 3.4 Secrets

- Never commit: the signing keystore or its passwords, the Firebase **service account** JSON, FCM server credentials, GitHub tokens.
  `google-services.json` (Android client config) is not a secret in the same way but keep real values out of source control anyway and
  document where the owner puts it.
- Server credentials go only into Render environment variables (owner sets them). Do not print values in logs or chat. If a credential is
  ever exposed, name its type and say it must be rotated.
- The signing key is created once, stored in the owner's password manager with an **offline backup**. Losing it means no update can ever
  install over the old app.

### 3.5 Existing gotchas from this repo (learned in production on 2026-12-12)

- New admin routes served by the TypeScript API (`/api/v1/admin/...`) need **all** of: the route in `apps/api/src/http/routes.ts`, the
  contract in `packages/contracts`, a rule in `apps/web/src/lib/admin/policy.ts` (`accessPolicy`), the path added to `usesCommerceApi`,
  and an unwrap of the API's `{ data, requestId }` envelope in `projectAdminResponse`. Missing the unwrap caused a 503 on Staff
  activity; missing `usesCommerceApi` caused a 404.
- Retained (legacy) routes need an entry in `apps/api/src/modules/auth/retained-policy.ts` **and** a row in
  `docs/migration/RETAINED_API_INVENTORY_2026-10-04.md` (a test compares them).
- Rejected input from the product form came back as a bare 400. When you add forms, return the **field names** that failed.
- Test new reads and writes against a **real disposable MongoDB** (`node scripts/tooling/test-commerce-integration.mjs tests/<file>.test.ts`),
  not only fakes.
- Production reads use `queryOptions` (`maxTimeMS: 3000`). Keep new queries indexed and small. The API once logged a
  `MongoWaitQueueTimeoutError` (pool of 10); never add a request-time query that scans a collection.

## 4. Architecture

```
Android phone/tablet
  +-- Capacitor shell (mobile/android-admin)
  |     +-- WebView -> https://admin.alminapharmacy.com   (all screens, sign-in, roles)
  |     +-- native: push (FCM), notification channel + sound, permission/battery checks, install-id, app version
  |
  +-- registers device -> POST  /api/v1/admin/devices          (token, installId, version, permissions)
  +-- heartbeat        -> PUT   /api/v1/admin/devices/:installId
API (Render)
  +-- staff_devices (new collection)
  +-- existing order push outbox -> Web Push (unchanged)
  |                              -> NEW: FCM send per device, isolated, flag-gated
  +-- NEW repeat/escalation worker (flag-gated)
Website (Vercel)
  +-- NEW: update banner, devices/health page, APK download route (staff-only)
```

Message shape for FCM: a **notification message** (so Android shows it even when the app is dead) with `android.priority: HIGH`,
`android.notification.channel_id: "new-orders"`, `android.notification.sound: "order_alarm"`, `visibility: PRIVATE`, a `tag`
(`order-alarm`) so a repeat replaces rather than stacks, and a small `data` block (`type`, `count`). Text: "New order" / "N orders to
confirm". Channel creation happens at app start (sound is fixed at creation; a new sound needs a **new channel id** and a shell release).

## 5. Data and API additions (all additive)

### 5.1 Collection `staff_devices`

Fields: `_id`, `installId` (app-generated random UUID, unique), `userId` (ObjectId), `kind` (`"android-fcm"`), `token` (FCM registration
token), `appVersion`, `androidVersion`, `model` (optional), `permissions` `{ notifications, fullScreen, batteryExempt, channelSound }`
(booleans), `lastSeenAt`, `createdAt`, `updatedAt`, `disabled` (set when the token is invalid or the user is deactivated).

Indexes (add in `apps/api/src/database/indexes.ts`, additive): unique `installId`; `{ userId: 1, disabled: 1 }`; `{ lastSeenAt: 1 }`.
No TTL on tokens; a daily cleanup of devices not seen for 90 days is a later nicety. Max devices per account: reuse the spirit of
`maxPushDevices` (15) and keep the newest.

### 5.2 Routes (TypeScript API, staff session required, same-origin and CSRF rules as other admin writes)

- `POST /api/v1/admin/devices` - register or refresh (upsert by `installId`). Body validated with strict zod. Never trust a `userId` from the
  client; use the session's user.
- `PUT /api/v1/admin/devices/:installId` - heartbeat (version, permissions, new token if it changed).
- `DELETE /api/v1/admin/devices/:installId` - on sign-out or "remove this device".
- `GET /api/v1/admin/devices` - administrators and owners list devices and health (last seen, version, permission flags). No tokens ever returned.
- `GET /api/v1/admin/app-release` - `{ latest: "1.0.3", minimumSupported: "1.0.0", downloadPath: "/admin/app/download" }` from server
  configuration (env `ANDROID_APP_LATEST`, `ANDROID_APP_MINIMUM`), so a release needs no code change.

Response bodies use the standard `{ data, requestId }` envelope. Mirror each in `policy.ts` and `projectAdminResponse`.

### 5.3 Env (owner sets on Render and Vercel, all optional)

`ANDROID_APP_ENABLED`, `FCM_ENABLED`, `FCM_PROJECT_ID`, `FCM_SERVICE_ACCOUNT_JSON` (base64), `ORDER_ALARM_REPEAT_ENABLED`,
`ORDER_ALARM_REPEAT_SECONDS` (default 60), `ORDER_ALARM_REPEAT_MAX` (default 10), `ORDER_ALARM_ESCALATE_AFTER_SECONDS` (default 300),
`ANDROID_APP_LATEST`, `ANDROID_APP_MINIMUM`. Document each in `backend/.env.production.example` with no values.

## 6. Phases

Each phase is its own PR (or PRs), tested, and merged only with the owner's go-ahead. Merge after closing time unless the PR is
docs-only or the Render ignored-paths filter is in place. After merge: confirm Render and Vercel deploys, then check logs.

### Phase 0 - Prerequisites and decisions (no code)

- [x] Owner: create a **Firebase project** (free), add an Android app with id `com.alminapharmacy.admin` **[ASK: confirm the id; it
      cannot change later]**. Done 2026-12-21: existing Firebase project `al-mina-ba5a8` ("Al Mina", Spark plan, account pharmacy.spmb) reused; Android app `com.alminapharmacy.admin` registered (nickname "Al Mina Admin (Android)"); Cloud Messaging API (V1) enabled, legacy API off. App id registered on the owner's instruction to set it up; it is now fixed.
- [x] Owner: provide the Android **`google-services.json`** (client config) to the developer machine; keep it out of git (3.4). Placed at `mobile/android-admin/android/app/google-services.json`, ignored by `mobile/android-admin/.gitignore`.
- [ ] Owner: create a **Firebase service account** with only the "Firebase Cloud Messaging API Admin" role, and place its JSON into Render
      as `FCM_SERVICE_ACCOUNT_JSON` (base64) **only when Phase 4 is ready to test**. Never paste it into chat.
- [ ] Owner: pick the **alarm sound** **[ASK]**: a loud, clear, royalty-free tone about 3-5 seconds (provide `order_alarm.ogg` or `.mp3`,
      and say where it came from for licensing). Claude can propose royalty-free options with sources.
- [ ] Owner: choose **two test devices of different brands** (for example one Samsung and one Xiaomi/Oppo) and a charger. **[ASK]**
- [ ] Owner (optional but recommended): set Render **Build Filters -> Ignored Paths** `mobile/**` and `docs/**` (3.2).
- [x] Developer machine: Android Studio (current stable), Android SDK platform and build tools, a JDK version required by the chosen
      Capacitor major (check the Capacitor docs for the exact JDK and Gradle versions; expect JDK 21 for current majors), `adb`,
      Node from `.nvmrc`. Verify with `adb devices` and an emulator or phone.
- [x] Confirm the current stable **Capacitor** major and its Android requirements from its official documentation before choosing versions.
- [ ] Decide the **APK hosting** option (Phase 5) **[ASK]**.

Exit: all [ASK] answers recorded in the Progress log.

### Phase 1 - Scaffold the shell (no server change)

PR touches only `mobile/android-admin/**`, `.gitignore`, eslint ignore, and docs.

- [x] Create `mobile/android-admin/` with its own `package.json`, lockfile, README (build, run, device install).
- [x] Capacitor config: app id, app name "Al Mina Admin", `server.url`, `allowNavigation`, `appendUserAgent`, `cleartext: false`,
      `webContentsDebuggingEnabled` only for debug builds.
- [x] Minimal local `www` placeholder (an "offline / cannot connect" page with a Retry button) because Capacitor requires a web directory.
- [x] Offline handling: if the remote URL fails to load, show the offline page, not a blank screen.
- [x] Launcher icon and splash from existing brand assets (`apps/web/public/maskable-512x512.png` and the logo); adaptive icon.
- [x] Manifest: `android:allowBackup="false"`, only needed permissions, `usesCleartextTraffic="false"`.
- [x] Build a **debug APK**, install on both test devices (done on one: Samsung Galaxy S23; second brand still to test), sign in with a test admin account, open orders, confirm the admin works as in Chrome
      (cookies persist across restarts, file inputs work, back button behaviour, text zoom, rotation).
- [x] Verify that navigating to another site (a link outside the admin host) does not load inside the app.
- [x] Confirm the root `package.json`, root lockfile, `apps/**` and `packages/**` are **unchanged**; run root `npm run lint`, `npm run typecheck`.

Exit: the shell opens the admin on two real devices; root build untouched; no server change.

### Phase 2 - Server groundwork (flag-gated, off by default)

PR touches `apps/api`, `packages/contracts`, `apps/web/src/lib/admin/policy.ts`, docs. Nothing user-visible happens with flags unset.

- [x] Contracts: device registration, heartbeat and device-list schemas (strict; the release schema comes with Phase 6) in `packages/contracts`.
- [x] `staff_devices` module in `apps/api/src/modules/notifications/` (or a new `devices/` module): register (upsert), heartbeat, remove, list.
- [x] Indexes added in `apps/api/src/database/indexes.ts`. **Owner step before setting `ANDROID_APP_ENABLED`:** indexes are applied by the migration script `scripts/migrations/api-indexes.ts`, not at API start, so run it once (additive; creates `staff_devices` and its four indexes) and confirm the unique `staff_device_install_unique` exists.
- [x] Routes added with the session identity, owner/administrator rules for the list, and the flag check (`ANDROID_APP_ENABLED` off -> `404`).
- [x] Gateway policy: rules in `accessPolicy`, `usesCommerceApi`, envelope unwrap in `projectAdminResponse`, and a unit test for each
      (see 3.5).
- [x] When a user is deactivated or signs out everywhere, mark their devices `disabled` (extend the existing deactivation path
      carefully; add a test).
- [x] Tests: unit tests for schemas; **real-database integration test** for register, refresh, heartbeat, list (no tokens leaked), cap of
      15 devices, flag off -> 404; gateway-policy tests. Register new test files in `package.json` (`test:unit` or `test:api`).
- [x] `npm run build:commerce`, `npm run test:api`, `npm run test:unit`, lint, typecheck pass (Playwright admin specs not run: no UI change; run them in CI or before release).

Exit: PR merged with flags unset; production behaviour unchanged (verify the storefront, admin login, orders list, Staff activity).

### Phase 3 - Push registration from the app

PR touches `mobile/android-admin/**` and a small admin-side hook in `apps/web` (the page asks the shell to register).

- [x] Add the Capacitor push plugin and (if needed) the app/device info plugin. Add `google-services.json` locally (not committed).
- [x] On sign-in inside the shell (detected by the user-agent token), the website calls a tiny bridge to: request the notification
      permission, create the notification channel `new-orders` (importance high, custom sound, vibration), get the FCM token, generate and
      store the `installId`, and call `POST /api/v1/admin/devices`. Wrap in try/catch; failure shows a quiet notice, never blocks the admin.
- [x] Token refresh -> `PUT` the new token. Sign-out -> `DELETE`.
- [x] Heartbeat on app open and every few hours while the app is alive (`PUT`), reporting app and Android version and permission state.
- [x] Put the alarm sound in `android/app/src/main/res/raw/` with a valid lowercase file name.
- [x] Web side: the bridge is loaded only when the shell token is present; ordinary browsers behave exactly as before (add a Playwright test
      that, without the token, nothing new renders or requests).
- [ ] Test: registration appears in `staff_devices` on the test devices (so far: one phone, local demo stack, checked in the database; still to do on both phones against the real deployment) (owner checks via the devices endpoint, not production data tools).

Exit (one device verified, the second brand still to test): both test devices show as registered with correct version and permission flags.

### Phase 4 - FCM sending and the alarm

PR touches `apps/api` (sender, worker), docs. Behind `FCM_ENABLED`.

Built as a **separate worker** (`modules/notifications/fcm-outbox.ts`, started by `backend/integrations/fcm.cjs`) that reads the same order jobs as Web Push
but owns its own `fcm*` job fields, its own activation record (`notification_controls` `staff-order-fcm-v1`: orders from before activation are never alerted)
and its own receipts (`staff_device_deliveries`). It does not run inside the Web Push worker, so nothing it does can touch a Web Push job. Differences from
the checklist below: `INVALID_ARGUMENT` disables a phone only when FCM says the registration token is invalid (a rejected request or a permissions
problem would otherwise switch every phone off); a 500 answer counts as unknown (never resent), 429 and 503 are retried up to 4 times with a delay.
**Owner step before enabling: run `scripts/migrations/api-indexes.ts` again** (new indexes `staff_fcm_job_claim` on `order_outbox` and
`staff_device_deliveries`).

- [x] FCM sender module: obtain a Google OAuth access token from the service account (sign a JWT with `node:crypto`, or a small, audited
      dependency; justify any new dependency per the repo's dependency rules), cache it until near expiry, call the FCM HTTP v1 send API.
      Timeouts of a few seconds; never retry in a way that can double-send an alarm.
- [x] Hook into the existing staff order push flow: after recipients are resolved (`routingRecipients`), look up their enabled
      `staff_devices` and send one FCM message per device. Use a **separate receipt** per device (like `pushReceiptId`) so an unknown
      outcome never resends. **A failure here must not alter the Web Push job's state.**
- [x] Handle FCM errors: `UNREGISTERED` / `NOT_FOUND` -> mark device `disabled`; `INVALID_ARGUMENT` -> log and disable; transient errors ->
      count and move on (the repeat rule covers a missed first alert).
- [x] Privacy: generic title/body, `visibility: PRIVATE`, no customer data.
- [x] Tests: unit tests with a fake FCM endpoint (success, 404 unregistered, 429, timeout); integration test that a Web Push job still
      completes when FCM fails; flag off -> nothing is sent; missing credentials -> no-op with one log line.
- [ ] Owner sets the Render env, then tests with the real devices: app closed, screen off, phone locked, do-not-disturb on and off, low
      battery mode, Wi-Fi vs mobile data.

Exit: a new test order rings both devices with the custom sound while the app is closed.

### Phase 5 - Repeat, escalation and cancel

PR touches `apps/api`. Behind `ORDER_ALARM_REPEAT_ENABLED`.

- [ ] Repeat worker: while any order for a branch is waiting to be confirmed, re-send the alarm to that branch's devices every
      `ORDER_ALARM_REPEAT_SECONDS`, up to `ORDER_ALARM_REPEAT_MAX`. Reuse the existing alert worker and wake loop patterns in
      `apps/api/src/modules/notifications/alert-worker.ts` and `wake.ts`; do not poll the orders collection on a tight timer.
- [ ] Cancel: stop the moment the order is confirmed on any device, cancelled, or none are waiting. Use the same "waiting orders"
      count the web alarm already uses. Add a `tag` so repeats replace the previous notification.
- [ ] Escalate: after `ORDER_ALARM_ESCALATE_AFTER_SECONDS` unconfirmed, notify owners/administrators once (and by the existing e-mail
      reminder path if configured). Escalation is once per order.
- [ ] Idempotency and restart safety: a restart must not resend a burst; persist the last sent time per order and the repeat count.
- [ ] Tests (real database): repeat count and spacing with a fake clock, cancel on confirm, restart does not resend, escalation fires
      once, flag off -> nothing, no effect on order state.

Exit: an unconfirmed test order repeats and then stops on confirm; owner escalation works once.

### Phase 6 - Update banner and APK download (basic updates)

PR touches `apps/web`, `apps/api`, docs.

- [ ] Release config: `GET /api/v1/admin/app-release` (5.2).
- [~] Banner component (done: shown only in the app when a newer release exists, dismissible for the visit; **minimum-supported gate not done**) in the admin (follow `docs/design/admin/` for style): shown only when the shell token reports an older version;
      "A new version is available. Update now"; dismissible. If the version is below `minimumSupported`, show a blocking "Update required"
      screen for app-only features (alarm settings) while leaving the rest of the admin usable in the app.
- [ ] **APK hosting [ASK]** - recommended: attach the signed APK to a **GitHub Release in this private repository**; a staff-only Next route
      `/admin/app/download` checks the staff session, then answers `302` to a short-lived download URL obtained server-side with a read-only
      token kept in Vercel env (the token never reaches the browser, and the APK bytes are not proxied through the function). Alternative:
      store the APK in the existing Drive media storage and stream it from the API. Do not commit APKs to git. Do not put the APK in
      `apps/web/public` (it would be public).
- [ ] Download page `/admin/app` (staff only): current version, a plain-language install guide (allow installs from this browser once,
      Play Protect message), file size, checksum (SHA-256) to compare.
- [ ] Banner shows nothing, and the routes answer 404, unless `ANDROID_APP_ENABLED`.
- [ ] Tests: banner shown/not shown by version, minimum-supported gate, download route requires a staff session, 302 target comes from
      server config only, no secrets in responses. Playwright: no banner in ordinary browsers.

Exit: from an old test build, the banner appears, the download works, installing over the old build keeps sign-in.

### Phase 7 - Device health page and setup checklist

- [ ] Admin page "Devices" (administrators and owners; under notifications): list from `GET /api/v1/admin/devices` with last seen, app
      version, permission flags, and a plain "Not seen for N hours" warning; a **Remove device** action.
- [ ] In-app setup checklist (shown in the shell on first run and from the notification settings): notifications allowed, **battery
      optimisation off** with a button that opens the right system screen, full-screen alerts allowed (Android 14+), channel sound
      enabled, volume check, and a **Test alarm** button (server sends a test message to this device only; rate limited).
- [ ] Staff guide `ANDROID_APP_STAFF_SETUP.md` finalised from the real screens, with screenshots if wanted.
- [ ] Tests: list excludes tokens; non-admin cannot list; test-alarm is rate limited and only targets the caller's own devices.

Exit: the owner can see every device's health from the admin and a new device can be set up from the checklist alone.

### Phase 8 - Pilot, hardening, release

- [ ] Build a **signed release APK** (release checklist). First release version `1.0.0`; bump on every release; keep a changelog.
- [ ] Two to three staff use it for several real days. Record missed or late alarms, battery behaviour, any vendor battery-killer problems.
- [ ] Review: security (locked origin, no debug, no backup, no secrets in the APK or repo), privacy (lock screen text), logs (no tokens in
      logs), failure modes (FCM down, token invalid, API restart during an alarm), and run the repo's security review skill on the diff.
- [ ] Update `docs/migration/MIGRATION_STATUS.md` and `docs/migration/ORDER_ALARM_2026-11-23.md` (add the native path and limits).
- [ ] Owner decision: roll out to all staff, or iterate.

Exit: pilot signed off by the owner.

### Phase 9 - Later (not part of the first release)

- POS device support (HP80, Sunmi V2-class): after the device check passes. Adds a printer plugin and layout tuning; a different alert
  path only if the device has no Google services.
- Lock-screen full-screen alert (custom messaging service and a full-screen intent; Android 14 needs a user-granted permission).
- Looping foreground-service alarm if re-notify proves not loud enough.
- Optional Firebase App Distribution or managed distribution if the staff count grows; Play Store if ever needed.
- Card payments stay on acquirer-certified terminals (see the earlier discussion); do not read or store card data in any app of ours.

## 7. Verification matrix (run before every release)

| Check | How |
|---|---|
| Storefront, web admin, checkout unaffected | Root lint, typecheck, `test:unit`, `test:api`, admin Playwright specs; smoke the live site after deploy |
| Flags off = no behaviour change | Run with all `ANDROID_*`, `FCM_*`, `ORDER_ALARM_REPEAT_*` unset |
| Web Push still works when FCM fails | Integration test (Phase 4) |
| Real devices | Two brands; app closed, screen off, locked, DND, battery saver, mobile data, airplane-mode recovery |
| Update path | Old build -> banner -> download -> install over -> still signed in |
| Security | Origin locked, no debug, no backup, no tokens or secrets in logs, lock-screen text generic |
| After merge | Render and Vercel deploys healthy, API status 200, storefront product page 200, admin login works |

## 8. Skills and tools

- **No Claude skill needs installing.** Useful existing ones: `mobile-native` (making a web app feel native), `security-review`
  (before the pilot), `ui-ux-pro-max` / `impeccable` (the banner and Devices page; follow `docs/design/admin/`), `code-review`.
- **On the owner's machine:** Android Studio, Android SDK, `adb`, the JDK version Capacitor requires, and a USB cable or Wi-Fi debugging
  for the test devices. The Android emulator cannot reproduce vendor battery killers or real lock-screen behaviour; real devices are required.
- **Accounts:** a free Firebase project. No Google Play developer account is needed.
- Always read the **installed** Capacitor version's official documentation before coding against it; do not rely on remembered
  versions or plugin names.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Vendor battery killers silence alarms | Setup checklist, heartbeat "not seen" warning, escalation, web alarm fallback |
| Alarm repeats forever or at the wrong time | Max count, cancel on confirm, tests with a fake clock, flag off by default |
| FCM outage or bad token | Per-device isolation, mark disabled, Web Push and the e-mail reminders remain |
| Lost signing key | Password manager plus offline backup before the first install |
| Old shell with a new server change | Minimum supported version gate and server tolerance for one old version |
| Someone installs an APK from outside | Checksum on the download page; the app only accepts updates signed with the same key (Android enforces this) |
| Accidental production impact from a PR | Flags off, additive changes, own folder outside workspaces, merge after closing or with Render ignored paths |

## 10. Starting prompt for the next session

> Read `docs/migration/ANDROID_APP_PLAN_2026-12-12.md` and its two companion documents. Follow the isolation rules in section 3 and do
> Phase 0 questions first with me, then one phase at a time. Do not merge anything without my go-ahead; merge after the pharmacy closes
> unless the PR is docs-only. Tick the plan's checkboxes and add a line to the Progress log at the end of every phase.

## Progress log

| Date | Phase | What happened | Next |
|---|---|---|---|
| 2026-12-12 | - | Plan written; no code yet | Phase 0 questions |
| 2026-12-20 | 1 (scaffold) | `mobile/android-admin/` created: Capacitor 9.2.0 pinned, own lockfile, app id `com.alminapharmacy.admin`, `server.url` + `allowNavigation` locked to the admin host, UA token `AlminaAndroid/1.0.0`, offline page (`errorPath`), brand icons and splash, backups off, cleartext off, `mobile/**` in the root eslint ignore. **Not done:** debug APK and the two-device checks (no JDK or Android SDK on the dev Mac; the owner builds per `mobile/android-admin/README.md`). Plan app id taken as `com.alminapharmacy.admin` (Phase 0 [ASK] not yet confirmed). | Owner builds and tests the debug APK on two devices, then Phase 2 |
| 2026-12-21 | 1 (build) | Debug APK builds successfully on the dev Mac (Android Studio's bundled JDK 25, SDK 37, Gradle 9.8.2): `app-debug.apk`, 4.9 MB. Two-device checks still pending (no phone connected). | Install on two phones of different brands and run the Phase 1 checks |
| 2026-12-21 | 1 (device checks) | Samsung Galaxy S23 (Android 17): sign-in, orders, photo upload, rotation, large text, offline page and external links (open in Chrome) pass. Two fixes found by the tests: `MainActivity` now flushes WebView cookies on pause/stop (sign-in did not survive a swipe-away) and handles the hardware back button itself (Capacitor 9 core has none, so back closed the app). **Open:** the same checks on a second phone of a different brand; Phase 0 [ASK] answers. | Second-device test, then Phase 2 |
| 2026-12-21 | 2 (server groundwork) | Flag-gated device registry added: strict contracts (`packages/contracts/src/devices.ts`), `apps/api/src/modules/devices/` (register upsert, heartbeat, remove, admin list with no tokens), `staff_devices` + 4 additive indexes, gateway rules/unwrap/`usesCommerceApi`, store logins allowed to register their own phone (list stays admin-only), device calls kept out of Staff activity, deactivation and "sign out everywhere" (`/auth/logout-all`, best effort) disable the person's devices (flag on only). Also touched, inertly: `storeAccountRouteAllowed` (shared with the retained API) and the Staff-activity `quiet` pattern. With `ANDROID_APP_ENABLED` unset the routes are not installed (404) and nothing else changes. Tests: `tests/devices.test.ts` (unit/policy) and `tests/devices-integration.test.ts` (real MongoDB). Decisions: password reset does not disable devices (same person, same phone); the app-release route stays in Phase 6; the per-device cap keeps the newest 15 by `lastSeenAt`. Playwright admin specs not run (no UI change). | Owner runs `scripts/migrations/api-indexes.ts`, reviews and merges after closing time (flags stay unset; this PR deploys both API and web), then verifies storefront, admin login, orders list, Staff activity |
| 2026-12-21 | 0 (Firebase) | Firebase project `al-mina-ba5a8` reused, Android app registered, `google-services.json` placed locally (git-ignored), FCM v1 enabled. **Still open:** FCM service account JSON (create only when Phase 4 is ready; role Firebase Cloud Messaging API Admin; goes to Render only), alarm sound, second test device, APK hosting choice, Render Ignored Paths. | Phase 3 can start |
| 2026-12-21 | 3 (push registration) | `@capacitor/push-notifications` and `@capacitor/device` 9.0.2 added; bridge in `apps/web/src/lib/admin/android-shell.ts` (loaded only when the `AlminaAndroid` token is present), mounted in the protected admin layout, sign-out removes the device first. Alarm sound is an original synthesised tone (`order_alarm.wav`). Verified on a Samsung S23 (Android 17) against the local demo stack with the device routes on: permission prompt, `new-orders` channel (importance 5, sound `order_alarm`), real FCM token registered with correct app/Android version, model and permissions, sign-out removed the record. Tests: `tests/android-shell.test.ts` (8) and `tests/e2e/android-shell.spec.ts` (ordinary browsers: zero device requests; in the app with the server flag off: one POST, 404, quiet). Dev-only `ALMINA_SHELL_DEV_URL` option added to the Capacitor config (read at sync time, loopback only). Full-screen and battery-exempt flags are reported off until Phase 7. Production install not done: needs PR 246/247 merged, the index script run and `ANDROID_APP_ENABLED` set. | Merge, enable, then install the production-config build on both phones and repeat the registration check |
| 2026-12-21 | 3 (alarm check) | Alarm sound replaced with a 12 s high warble. Tested on the S23: app swiped from recents (process gone, not force-stopped) and screen locked, a Firebase console notification to channel `new-orders` arrived in about 40 s at importance 5 and the sound played for the full 12 s. This proves the channel and device side only; the server-sent order push and the repeat until acknowledged are Phase 4. Channel sound is fixed at first creation, so installs made before this change keep the old sound until reinstalled. | Phase 4 |
| 2026-12-21 | 3 (sound) | Owner reviewed the 12 s warble and asked for a ringing style like food-delivery order alarms; replaced `order_alarm.wav` with an original 15 s bell-like ring (approved by the owner on the Mac before the change). Installs that already created the `new-orders` channel keep the old sound until reinstalled. | Phase 4 |
| 2026-12-21 | 4 (FCM sender) | `fcm.ts` (service-account sign-in with `node:crypto`, no new dependency; token cached until near expiry; one send per call, no internal retry), `fcm-outbox.ts` (per-phone receipts, isolated from Web Push), `backend/integrations/fcm.cjs`, wired in `backend/server.js` (off unless `FCM_ENABLED=true`; missing or unusable credentials: no worker and one log line). Tests: `tests/fcm.test.ts` (7), `tests/fcm-startup.test.ts` (3), `tests/fcm-integration.test.ts` (9, real MongoDB: once per phone, Web Push unaffected by an FCM failure, unknown outcome never resent, unregistered phone disabled, retries capped, two racing workers send once, deadline). Not done: the real-device test of a server-sent alert (needs the owner's service account in Render). | Owner: create the service account, set Render env, run the index script; then device test |
| 2026-12-21 | 4 (open items) | (1) Resolved by the real FCM test in the next row. (2) **App in the foreground shows no alert**: the push plugin's Android code posts nothing for a notification message unless `presentationOptions` is configured (it is not), so a phone with the admin open on screen gets no OS alarm from this feature; only the web alarm (needs a tap to arm) covers it. Fix belongs to the shell (`capacitor.config.ts` `PushNotifications.presentationOptions`, or play the web alarm on `pushNotificationReceived`), not to the server. | Owner: service account; then a shell PR for the foreground case |
| 2026-12-21 | 4 (real FCM test) | Service account `almina-fcm-sender` (role Firebase Cloud Messaging API Admin only) created in `al-mina-ba5a8`; its key is kept outside the repo and was never printed. Tested end to end on the S23 against the disposable local demo database: dev build, signed in as the demo admin, app swiped from recents (process gone) and phone locked, then a real order through `POST /api/orders`. The worker wrote an `accepted` receipt in `staff_device_deliveries` and the phone rang with the long alarm. This proves the OAuth exchange and the v1 field names. Earlier in the same run, a token left over from a previous install was refused as `NotRegistered`; the worker disabled that phone record as designed. `scripts/tooling/dev-demo.mts` now forwards `FCM_ENABLED` and `FCM_SERVICE_ACCOUNT_JSON` (only when both are set) for this kind of test. | Owner: Render env; foreground-alert shell PR |
| 2026-12-21 | 4 (foreground alert) | Shell fix for the open-app case: `capacitor.config.ts` sets `PushNotifications.presentationOptions` to `alert` and `sound`, and the manifest gets a default FCM channel (`new-orders`) because the plugin only posts when application meta-data exists. Tested on the S23 against the local demo with the admin open on screen: a server-sent order alert posted a notification on channel `new-orders` (importance 5, tag `order-alarm`). Needs a rebuilt APK on staff phones. | Rebuild and reinstall the APK |
| 2026-12-21 | 6 (download page, early) | Owner chose **GitHub Release** hosting. Added `/admin/app` (staff only: version, size, SHA-256, install steps, shows installed vs newest version when opened inside the app) and `/admin/app/download` (404 unless `ANDROID_APP_ENABLED`, 401 without a staff session, otherwise a 302 to GitHub's short-lived signed link; the read-only `ANDROID_RELEASE_TOKEN` stays on the server and only the `*.githubusercontent.com` https target is followed). A "Get the app" link sits in Notifications. The update banner and minimum-version gate are still to do. Inside the app the page tells staff to download from Chrome, because the app's web view cannot save files. Needs on Vercel: `ANDROID_APP_ENABLED=true`, `ANDROID_RELEASE_TOKEN`. | Owner: token, first signed release |
| 2026-12-21 | 6 (first release, 1.0.0) | Signed release APK built from clean `master` (`f118ea43`): apksigner verify OK (v2+v3, one signer), not debuggable, backup off, cleartext off, config URL only the admin host, 3,228,880 bytes. Key and password file kept outside the repo in `~/.almina-secrets/` (**owner must back both up**; losing the key means every phone must reinstall). GitHub Release `android-v1.0.0` published with `almina-admin-1.0.0.apk` and the SHA-256 line. Production: `ANDROID_APP_ENABLED=true` and the sensitive `ANDROID_RELEASE_TOKEN` (fine-grained, this repo, Contents read-only, expires in a year: **renew**) set on Vercel and redeployed. Checked live: signed out the download answers 401; signed in as staff `/app` shows 1.0.0, 3.1 MB and the matching checksum, and the download redirects to GitHub. **Not yet tested:** a real staff sign-in, push and alarm on the minified release build, and a real file download from the page. |
| 2026-12-21 | 6 (update banner) | Protected admin layout shows `AndroidUpdateBanner` ("A new version of the app is available ... Update now" / "Not now") only when the switch is on, the user agent carries `AlminaAndroid/X.Y.Z` and the newest GitHub release is newer. The release lookup is shared and remembered for 10 minutes (1 minute after a failure), so pages do not wait on GitHub; a failed lookup shows nothing. "Update now" opens `/admin/app`; "Not now" hides it until the app is next started. Tests: `updateOffer` and the cache in `tests/android-release.test.ts`; Playwright: no banner in ordinary browsers or in the app with no known release. **Not tested live:** the banner itself (needs a real newer release in GitHub, so it can only be seen when 1.0.1 exists). Minimum-version block still to do. | Owner: review and merge; see the banner when the next release is published |
