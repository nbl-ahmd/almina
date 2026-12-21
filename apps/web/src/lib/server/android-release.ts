import 'server-only';
import {
  androidDownloadDecision,
  latestAndroidRelease,
  type AndroidRelease,
  type ReleaseSource,
} from '../admin/android-release';

/** The Android app switch for the website. Unset means the page and the download do not exist (they answer 404). */
export const androidAppEnabled = () => process.env.ANDROID_APP_ENABLED === 'true';

/** The signed APKs live in this repository's releases. The token is a read-only, single-repository GitHub token kept in the
 *  server's environment; it never reaches a browser or a response. */
const source = (): ReleaseSource | null => {
  const token = process.env.ANDROID_RELEASE_TOKEN;
  return token ? { repository: 'nbl-ahmd/almina', token } : null;
};

/** The newest published app, or null when none is configured or published, or GitHub does not answer. */
export async function currentAndroidRelease(): Promise<AndroidRelease | null> {
  const where = source();
  return where ? latestAndroidRelease(where).catch(() => null) : null;
}

/** Where to send a signed-in staff member to download the app, or the reason there is nowhere. */
export async function androidDownload(signedIn: boolean) {
  return androidDownloadDecision({ enabled: androidAppEnabled(), signedIn, source: source() });
}

import { createReleaseCache } from '../admin/android-release';
/** The same answer as `currentAndroidRelease`, remembered for a few minutes: for the banner shown on every admin page. */
export const cachedAndroidRelease = createReleaseCache(currentAndroidRelease);
