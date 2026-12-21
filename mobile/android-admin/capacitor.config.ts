import type { CapacitorConfig } from '@capacitor/cli';

// The app is a thin shell: every screen, role and rule lives on the admin website.
// It may only ever load the admin host (plan section 3.3).
const adminHost = 'admin.alminapharmacy.com';

const config: CapacitorConfig = {
  appId: 'com.alminapharmacy.admin',
  appName: 'Al Mina Admin',
  webDir: 'www',
  // Recognised by the website as "running inside the shell". Other browsers never send it.
  appendUserAgent: 'AlminaAndroid/1.0.0',
  server: {
    url: `https://${adminHost}`,
    cleartext: false,
    allowNavigation: [adminHost],
    errorPath: 'index.html',
  },
  android: {
    allowMixedContent: false,
    // Debugging stays off unless a debug build turns it on (see README).
    webContentsDebuggingEnabled: false,
  },
};

export default config;
