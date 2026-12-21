/** Finding the newest signed Android app and handing staff a short-lived download link for it.
 *  The APK is attached to a GitHub release (tag `android-vX.Y.Z`, file `almina-admin-X.Y.Z.apk`) in the private repository; this
 *  module asks GitHub with a read-only token and never gives the token, or a link that lasts, to a browser. */

export type ReleaseSource = { repository: string; token: string };
export type AndroidRelease = {
  version: string;
  assetId: number;
  size: number;
  /** Lower-case SHA-256 of the file, from the release notes, so staff can compare it; null when the notes do not carry one. */
  sha256: string | null;
  publishedAt: string | null;
};
type Fetch = typeof fetch;
type Asset = { id?: unknown; name?: unknown; size?: unknown; state?: unknown };
type Release = { tag_name?: unknown; draft?: unknown; prerelease?: unknown; published_at?: unknown; body?: unknown; assets?: unknown };

const api = 'https://api.github.com';
const tagPattern = /^android-v(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const apkSize = 200 * 1024 * 1024;

export const versionParts = (version: string) => version.split('.').map(Number) as [number, number, number];
/** Positive when `a` is newer than `b`. */
export function compareVersions(a: string, b: string) {
  const x = versionParts(a), y = versionParts(b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
const validVersion = (value: string) => /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value);

/** The app version a phone reports in its user agent (`AlminaAndroid/1.0.0`), or null in an ordinary browser. */
export function installedAppVersion(userAgent: string | null | undefined) {
  const version = /\bAlminaAndroid\/(\d{1,3}\.\d{1,3}\.\d{1,3})\b/.exec(userAgent ?? '')?.[1];
  return version && validVersion(version) ? version : null;
}

/** The newest ordinary (not draft, not pre-release) release that carries its APK. Pure: takes GitHub's list as received. */
export function pickRelease(releases: unknown): AndroidRelease | null {
  if (!Array.isArray(releases)) return null;
  let best: AndroidRelease | null = null;
  for (const entry of releases as Release[]) {
    if (typeof entry !== 'object' || entry === null || entry.draft === true || entry.prerelease === true) continue;
    const match = typeof entry.tag_name === 'string' ? tagPattern.exec(entry.tag_name) : null;
    if (!match) continue;
    const version = `${match[1]}.${match[2]}.${match[3]}`;
    if (best && compareVersions(version, best.version) <= 0) continue;
    const asset = (Array.isArray(entry.assets) ? (entry.assets as Asset[]) : []).find((item) =>
      item && item.name === `almina-admin-${version}.apk` && item.state === 'uploaded' && Number.isSafeInteger(item.id) && (item.id as number) > 0
      && Number.isSafeInteger(item.size) && (item.size as number) > 0 && (item.size as number) <= apkSize);
    if (!asset) continue;
    const sha = typeof entry.body === 'string' ? /\bSHA-?256\b[^0-9a-f]{0,12}([0-9a-f]{64})\b/i.exec(entry.body)?.[1] : undefined;
    best = {
      version, assetId: asset.id as number, size: asset.size as number, sha256: sha ? sha.toLowerCase() : null,
      publishedAt: typeof entry.published_at === 'string' && !Number.isNaN(Date.parse(entry.published_at)) ? entry.published_at : null,
    };
  }
  return best;
}

const headers = (token: string, accept: string) => ({
  authorization: `Bearer ${token}`, accept, 'x-github-api-version': '2022-11-28', 'user-agent': 'almina-admin',
});
const repositoryPattern = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export async function latestAndroidRelease(where: ReleaseSource, fetchImpl: Fetch = fetch): Promise<AndroidRelease | null> {
  if (!repositoryPattern.test(where.repository)) return null;
  const response = await fetchImpl(`${api}/repos/${where.repository}/releases?per_page=20`, {
    headers: headers(where.token, 'application/vnd.github+json'), cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  return pickRelease(await response.json());
}

/** GitHub answers an asset request with a redirect to a short-lived signed address on its own download hosts; nothing else is followed. */
export function safeDownloadTarget(location: string | null) {
  if (!location) return null;
  try {
    const url = new URL(location);
    return url.protocol === 'https:' && !url.username && !url.password && /(^|\.)githubusercontent\.com$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

export type DownloadDecision =
  | { kind: 'notFound' } | { kind: 'unauthorized' } | { kind: 'unavailable' } | { kind: 'redirect'; location: string };

/** Everything the download address decides, without touching a request: the switch first, then the staff session, then GitHub. */
export async function androidDownloadDecision(input: { enabled: boolean; signedIn: boolean; source: ReleaseSource | null; fetchImpl?: Fetch }): Promise<DownloadDecision> {
  if (!input.enabled) return { kind: 'notFound' };
  if (!input.signedIn) return { kind: 'unauthorized' };
  if (!input.source) return { kind: 'unavailable' };
  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    const release = await latestAndroidRelease(input.source, fetchImpl);
    if (!release) return { kind: 'unavailable' };
    const response = await fetchImpl(`${api}/repos/${input.source.repository}/releases/assets/${release.assetId}`, {
      headers: headers(input.source.token, 'application/octet-stream'), cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
    const location = response.status >= 300 && response.status < 400 ? safeDownloadTarget(response.headers.get('location')) : null;
    return location ? { kind: 'redirect', location } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** The newer version to offer a phone running the app, or null (ordinary browser, same or newer version, no release known). */
export function updateOffer(installed: string | null, release: Pick<AndroidRelease, 'version'> | null) {
  return installed && release && compareVersions(release.version, installed) > 0 ? release.version : null;
}

/** Remembers the newest release for a few minutes, so the banner does not ask GitHub on every admin page. A failed lookup is
 *  remembered for a shorter time, so a GitHub hiccup neither hides a real update for long nor makes every page wait. */
export function createReleaseCache(load: () => Promise<AndroidRelease | null>, now: () => number = Date.now, hitMs = 10 * 60_000, missMs = 60_000) {
  let value: AndroidRelease | null = null, until = 0, pending: Promise<AndroidRelease | null> | null = null;
  return () => {
    if (now() < until) return Promise.resolve(value);
    pending ??= load().catch(() => null).then(found => { value = found; until = now() + (found ? hitMs : missMs); return found; }).finally(() => { pending = null; });
    return pending;
  };
}
