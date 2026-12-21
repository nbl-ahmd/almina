# Al Mina Admin - Android shell (Capacitor)

A thin Android app that opens `https://admin.alminapharmacy.com`. All screens, roles and order logic stay on the website.
Plan, decisions and isolation rules: `docs/migration/ANDROID_APP_PLAN_2026-12-12.md`.

This folder is **not** an npm workspace. It has its own `package.json` and lockfile; the root install, lint, typecheck and
builds never touch it. Run all commands below from this folder.

## What it does (Phase 1)

- Loads the admin site in a WebView (`server.url`), appends `AlminaAndroid/<version>` to the user agent, allows navigation to the
  admin host only, no cleartext traffic, no mixed content, no backups.
- If the site cannot be loaded, shows `www/index.html` (offline page with a Try again button) instead of a blank screen.
- Push, alarm and updates arrive in later phases.

## Requirements

- Node 24 (`.nvmrc` at the repo root), Android Studio (current stable) with the Android SDK platform 37 and build tools, JDK 21,
  `adb`. Capacitor 9.2.0 (pinned).

## Build and run a debug app

```bash
npm ci
npx cap sync android        # copies capacitor.config.ts and www/ into the Android project
npx cap open android        # opens Android Studio; press Run on a connected phone
```

Command line alternative (`ANDROID_HOME` set; Android Studio's bundled JDK works: `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`; the first build downloads Gradle and dependencies and took about 12 minutes):

```bash
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

To inspect the page in Chrome (`chrome://inspect`) on a **local debug build only**, set `webContentsDebuggingEnabled: true` in
`capacitor.config.ts`, run `npx cap sync android`, and revert it before committing.

## Changing the app version

Keep these three in step: `package.json` `version`, `appendUserAgent` in `capacitor.config.ts`, and `versionName` / `versionCode`
in `android/app/build.gradle`.

## Never commit

Keystores or passwords, Firebase service-account JSON, `google-services.json` with real values, `local.properties`, `build/`,
`.gradle/`, APK or AAB files. The `.gitignore` files in this folder cover the build output.

## Push registration (Phase 3)

Plugins: `@capacitor/push-notifications` and `@capacitor/device`, both pinned. The admin website (not this project) does the work: when its
user agent carries `AlminaAndroid/x.y.z` it asks for the notification permission, creates the `new-orders` channel (importance high,
sound `order_alarm`, vibration), gets the FCM token and calls `POST /api/admin/devices`; the app version comes from the user-agent token.
Sign-out calls `DELETE` first. The code is `apps/web/src/lib/admin/android-shell.ts`.

- **`google-services.json`** is required for push and is not in git. Download it from the Firebase console (project settings, the Android
  app `com.alminapharmacy.admin`) into `android/app/google-services.json`. Without it the app still builds and runs; push just does nothing.
- **Alarm sound**: `android/app/src/main/res/raw/order_alarm.wav` is a 15-second bell-like ring with a fast flutter (1.8 s on, 0.35 s off, seven times) synthesised for this project; it imitates the style of food-delivery order alarms but copies no existing recording (no licensing issue). To change
  it keep the file name, but note that Android fixes a channel's sound when it is first created: an already-installed app keeps the old
  sound until its channel id changes (a new release) or the app is reinstalled.
- The shell reports full-screen and battery-exemption state as off until the device health page (Phase 7) measures them.

### Testing against a local server

The production shell cannot reach a local server. For development only:

```bash
npm run dev:demo   # from the repo root, with ANDROID_APP_ENABLED=true in the environment to switch the device routes on
adb reverse tcp:4760 tcp:4760
ALMINA_SHELL_DEV_URL=http://127.0.0.1:4760/admin/login npx cap sync android
cd android && ./gradlew assembleDebug && adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The demo's sign-in is the public synthetic `demo-admin` account. This build looks identical to the real app but has WebView debugging on.
Afterwards run a plain `npx cap sync android` (no variable) and **rebuild**, so the app is back on the production admin host. Before
installing or sharing any APK, check what it points at:

```bash
unzip -p android/app/build/outputs/apk/debug/app-debug.apk assets/capacitor.config.json | grep '"url"'   # must be https://admin.alminapharmacy.com
```

Never distribute an APK synced with `ALMINA_SHELL_DEV_URL`. Note: `pm clear` or reinstalling clears the app's sign-in.

Known limit: Capacitor adds its native bridge to the remote page at document start, which the website's script policy cannot block. A very old Android WebView without that feature falls back to inline injection, which the policy does block; on such a phone registration silently does nothing (update Android System WebView).

