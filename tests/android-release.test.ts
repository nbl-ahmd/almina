import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  androidDownloadDecision, compareVersions, installedAppVersion, latestAndroidRelease, pickRelease, safeDownloadTarget,
} from '../apps/web/src/lib/admin/android-release';

const sha = 'ab'.repeat(32);
const asset = (version: string, over: Record<string, unknown> = {}) => ({ id: 77, name: `almina-admin-${version}.apk`, size: 5_000_000, state: 'uploaded', ...over });
const release = (version: string, over: Record<string, unknown> = {}) => ({
  tag_name: `android-v${version}`, draft: false, prerelease: false, published_at: '2026-12-21T05:00:00Z', body: `SHA-256: ${sha}`, assets: [asset(version)], ...over,
});
const source = { repository: 'nbl-ahmd/almina', token: 'synthetic-token' };

test('the newest ordinary release with its file wins, and the checksum comes from the notes', () => {
  const picked = pickRelease([release('1.0.0'), release('1.2.0', { assets: [asset('1.2.0', { id: 90 })] }), release('1.10.0', { draft: true }), release('2.0.0', { prerelease: true })]);
  assert.deepEqual(picked, { version: '1.2.0', assetId: 90, size: 5_000_000, sha256: sha, publishedAt: '2026-12-21T05:00:00Z' });
  assert.equal(pickRelease([release('1.0.0'), release('1.2.0')])!.version, '1.2.0');
});

test('releases without a usable file, or with another tag, are ignored', () => {
  assert.equal(pickRelease([release('1.0.0', { assets: [] })]), null);
  assert.equal(pickRelease([release('1.0.0', { assets: [asset('1.0.0', { name: 'other.apk' })] })]), null);
  assert.equal(pickRelease([release('1.0.0', { assets: [asset('1.0.0', { state: 'starter' })] })]), null);
  assert.equal(pickRelease([release('1.0.0', { assets: [asset('1.0.0', { size: 400 * 1024 * 1024 })] })]), null);
  assert.equal(pickRelease([release('1.0.0', { tag_name: 'v1.0.0' })]), null);
  assert.equal(pickRelease('nope'), null);
  assert.equal(pickRelease([release('1.0.0', { body: 'no checksum here' })])!.sha256, null);
});

test('versions compare numerically and the shell version is read from the user agent', () => {
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(installedAppVersion('Mozilla/5.0 Chrome/140 Mobile Safari/537.36 AlminaAndroid/1.2.3'), '1.2.3');
  assert.equal(installedAppVersion('Mozilla/5.0 Chrome/140'), null);
  assert.equal(installedAppVersion(null), null);
});

test('only a signed https address on GitHub download hosts is followed', () => {
  assert.equal(safeDownloadTarget('https://release-assets.githubusercontent.com/x?sig=1'), 'https://release-assets.githubusercontent.com/x?sig=1');
  for (const bad of ['http://objects.githubusercontent.com/x', 'https://evil.example/x', 'https://githubusercontent.com.evil.example/x', 'https://u:p@objects.githubusercontent.com/x', '/relative', '', null]) assert.equal(safeDownloadTarget(bad), null);
});

function github(options: { assetStatus?: number; location?: string; listStatus?: number } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    if (String(url).includes('/releases?')) return Response.json([release('1.0.0')], { status: options.listStatus ?? 200 });
    return new Response(null, { status: options.assetStatus ?? 302, headers: options.location === undefined ? { location: 'https://release-assets.githubusercontent.com/signed' } : options.location ? { location: options.location } : {} });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

test('the download answers 404 unless the switch is on, and 401 without a staff session, before asking GitHub anything', async () => {
  const { calls, fetchImpl } = github();
  assert.deepEqual(await androidDownloadDecision({ enabled: false, signedIn: true, source, fetchImpl }), { kind: 'notFound' });
  assert.deepEqual(await androidDownloadDecision({ enabled: true, signedIn: false, source, fetchImpl }), { kind: 'unauthorized' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await androidDownloadDecision({ enabled: true, signedIn: true, source: null, fetchImpl }), { kind: 'unavailable' });
});

test('a signed-in member is sent to GitHub\'s short-lived address, and the token only travels to GitHub', async () => {
  const { calls, fetchImpl } = github();
  assert.deepEqual(await androidDownloadDecision({ enabled: true, signedIn: true, source, fetchImpl }), { kind: 'redirect', location: 'https://release-assets.githubusercontent.com/signed' });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url.startsWith('https://api.github.com/repos/nbl-ahmd/almina/')));
  assert.equal(calls[1]!.url, 'https://api.github.com/repos/nbl-ahmd/almina/releases/assets/77');
  assert.equal(calls[1]!.init.redirect, 'manual');
  assert.equal((calls[1]!.init.headers as Record<string, string>).accept, 'application/octet-stream');
});

test('anything unexpected from GitHub is "not available", never a redirect elsewhere', async () => {
  for (const options of [{ location: 'https://evil.example/x' }, { assetStatus: 200 }, { assetStatus: 404 }, { location: '' }, { listStatus: 403 }]) {
    const { fetchImpl } = github(options);
    assert.deepEqual(await androidDownloadDecision({ enabled: true, signedIn: true, source, fetchImpl }), { kind: 'unavailable' });
  }
  const failing = (async () => { throw new Error('network'); }) as typeof fetch;
  assert.deepEqual(await androidDownloadDecision({ enabled: true, signedIn: true, source, fetchImpl: failing }), { kind: 'unavailable' });
  assert.equal(await latestAndroidRelease({ repository: 'not a repo', token: 'x' }, github().fetchImpl), null);
});

test('an update is offered only to the app, only when the published version is newer', async () => {
  const { updateOffer, createReleaseCache } = await import('../apps/web/src/lib/admin/android-release');
  const newest = { version: '1.1.0', assetId: 1, size: 1, sha256: null, publishedAt: null };
  assert.equal(updateOffer('1.0.0', newest), '1.1.0');
  assert.equal(updateOffer('1.1.0', newest), null);
  assert.equal(updateOffer('1.2.0', newest), null);
  assert.equal(updateOffer(null, newest), null, 'an ordinary browser never gets the banner');
  assert.equal(updateOffer('1.0.0', null), null);
  let clock = 0, calls = 0, fail = false;
  const cached = createReleaseCache(async () => { calls++; if (fail) throw new Error('down'); return newest; }, () => clock);
  await Promise.all([cached(), cached(), cached()]);
  assert.equal(calls, 1, 'simultaneous pages share one lookup');
  clock = 9 * 60_000; await cached(); assert.equal(calls, 1);
  clock = 11 * 60_000; fail = true; assert.equal(await cached(), null); assert.equal(calls, 2, 'a failed lookup yields no banner');
  clock += 30_000; await cached(); assert.equal(calls, 2, 'and is not retried on every page');
  clock += 40_000; fail = false; assert.equal((await cached())!.version, '1.1.0'); assert.equal(calls, 3);
});
