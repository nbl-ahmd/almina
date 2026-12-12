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

- [ ] Build on a clean checkout of `master` (`mobile/android-admin`), not from a dirty working tree.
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

- [ ] Attach the APK to the GitHub Release (private repo) named `android-vX.Y.Z`, with the checksum and changelog.
- [ ] Set `ANDROID_APP_LATEST` to the new version in Vercel (and API if used). Set `ANDROID_APP_MINIMUM` only if old versions must be
      blocked (rare).
- [ ] Open `/admin/app` as staff on an old build: banner appears, download works.
- [ ] Tell staff (WhatsApp group or similar) what changed and that they tap **Update**.

## After

- [ ] Within a day, check the Devices page: every active device reports the new version, or is followed up.
- [ ] Add a line to the plan's Progress log.

## If something is wrong

- Do not delete the previous release. Point `ANDROID_APP_LATEST` back to the previous version to stop the banner, and fix forward with
  a higher `versionCode` (Android cannot install a lower one over a newer one without uninstalling).
- The website and the web alarm keep working in Chrome the whole time.
