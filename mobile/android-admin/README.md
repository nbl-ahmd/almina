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
