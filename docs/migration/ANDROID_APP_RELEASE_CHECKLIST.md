# Android admin app - release checklist

Part of [the plan](ANDROID_APP_PLAN_2026-12-12.md). Follow in order for every release. The website needs no release: it updates
itself. A release is only needed when the **native shell** changes (sound, channel, permissions, plugins, printer, security fixes).

## Before building

- [ ] The change is merged to `master` and the server side it depends on is deployed (server must tolerate the previous shell too).
- [ ] Decide the new version `X.Y.Z` (patch for fixes, minor for features). Update it in the Android project (`versionName`) and
      increase `versionCode` by at least 1 (Android refuses an update with a lower or equal `versionCode`).
- [ ] If the notification sound or channel changes: use a **new channel id** (an existing channel's sound cannot be edited) and keep the
      old channel until staff have updated.
- [ ] Write the changelog line (what changed, whether an update is required).

## Build and sign

- [ ] Build on a clean checkout of `master` (`mobile/android-admin`), not from a dirty working tree. In a separate worktree copy in the local-only
      `google-services.json` and `local.properties` (never committed), and run `npx cap sync android` with
      `NODE_PATH=<main checkout>/node_modules` (the bare worktree has no TypeScript for `capacitor.config.ts`). Do **not** set
      `ALMINA_SHELL_DEV_URL`; check with `unzip -p <apk> assets/capacitor.config.json | grep '"url"'` that only the admin host is there.
      Build with `JAVA_HOME` = Android Studio's bundled JDK and `ANDROID_HOME=~/Library/Android/sdk`: `./gradlew assembleRelease`.
- [ ] Sign by hand (the Gradle release is unsigned): `zipalign -p -f 4` the APK, then `apksigner sign` with the keystore (`export` the
      password so `apksigner` can read it) and `apksigner verify --print-certs` (one signer, v2 and v3). Tools are in
      `~/Library/Android/sdk/build-tools/<version>/`.
- [ ] Sign with the **release keystore** from the owner's password manager. Never use the debug key. Never commit the keystore or its
      passwords.
- [ ] Confirm the APK is a release build: debugging off, backup off, only the admin host allowed.
- [ ] Record the APK **SHA-256** checksum.

## Test before anyone else gets it

- [ ] Install over the **previous release** on both test devices: sign-in and settings are kept.
- [ ] Fresh install on a clean device: first-run checklist appears and completes.
- [ ] Test alarm with the app closed, screen off and phone locked. Confirm the sound, the repeat, and that confirming the order stops it.
- [ ] Check the Devices page shows the new version.
- [ ] Open a link outside the admin: it must not load inside the app.

## Publish

One-time setup (owner): create a GitHub **fine-grained token** for this repository only, permission **Contents: read-only**, and set it in
Vercel as `ANDROID_RELEASE_TOKEN` together with `ANDROID_APP_ENABLED=true` (web). The token stays on the server; staff never see it.

- [ ] Create a GitHub Release (private repo; `gh release create` needs the **full 40-character commit** for `--target`) with the tag `android-vX.Y.Z` (for example `android-v1.0.1`). Leave it as a normal release: drafts and
      pre-releases are ignored.
- [ ] Attach the signed APK named exactly `almina-admin-X.Y.Z.apk`.
- [ ] In the release notes put the changelog and a line `SHA-256: <64 hex characters>` (`shasum -a 256 almina-admin-X.Y.Z.apk`). The download
      page shows it so staff can compare.
- [ ] Open `/admin/app` as staff in Chrome: it shows the new version, size and checksum, and **Download app** saves the file. The newest
      release is picked automatically; there is no version setting to change.
- [ ] Tell staff (WhatsApp group or similar) what changed and to download it from the Android app page (Notifications, then **Get the app**).
- [ ] Later (Phase 6): the in-app update banner and the minimum-version block.

## After

- [ ] Within a day, check the Devices page: every active device reports the new version, or is followed up.
- [ ] Add a line to the plan's Progress log.

## If something is wrong

- Do not delete the previous release. Mark the bad release as a pre-release on GitHub (the page then offers the one before it), and fix forward with
  a higher `versionCode` (Android cannot install a lower one over a newer one without uninstalling).
- The website and the web alarm keep working in Chrome the whole time.
