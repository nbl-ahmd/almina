import type { CapacitorConfig } from '@capacitor/cli';

// The app is a thin shell: every screen, role and rule lives on the admin website.
// It may only ever load the admin host (plan section 3.3).
const adminHost = 'admin.alminapharmacy.com';

// LOCAL TESTING ONLY: `ALMINA_SHELL_DEV_URL=http://localhost:3000 npx cap sync android` points a debug build at a dev server reached
// through `adb reverse`, with WebView debugging on. It is read at sync time only, so a build made without it is always the production
// shell. Never ship an APK that was synced with it: check `unzip -p <apk> assets/capacitor.config.json` shows the admin https URL.
const devUrl = process.env.ALMINA_SHELL_DEV_URL;
const dev = devUrl && /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}(\/[A-Za-z0-9\/_-]*)?$/.test(devUrl) ? new URL(devUrl) : undefined;
if (devUrl && !dev) throw new Error('ALMINA_SHELL_DEV_URL must be http://localhost:<port>[/path] or http://127.0.0.1:<port>[/path]');

const config: CapacitorConfig = {
  appId: 'com.alminapharmacy.admin',
  appName: 'Al Mina Admin',
  webDir: 'www',
  // Recognised by the website as "running inside the shell". Other browsers never send it.
  appendUserAgent: 'AlminaAndroid/1.0.0',
  server: {
    url: dev ? dev.href : `https://${adminHost}`,
    cleartext: Boolean(dev),
    allowNavigation: [dev ? dev.hostname : adminHost],
    errorPath: 'index.html',
  },
  plugins: {
    // With the app open on screen, Android posts nothing for a notification message by itself; without this a staff member looking at
    // the admin would get no OS alarm for a new order. "alert" posts it on the message's own channel (new-orders, which has the alarm sound).
    PushNotifications: { presentationOptions: ['alert', 'sound'] },
  },
  android: {
    allowMixedContent: false,
    // Debugging stays off for the production shell.
    webContentsDebuggingEnabled: Boolean(dev),
  },
};

export default config;
