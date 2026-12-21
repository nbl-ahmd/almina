import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireIdentity } from '../../../../../lib/server/admin/gateway';
import { androidAppEnabled, currentAndroidRelease } from '../../../../../lib/server/android-release';
import { compareVersions, installedAppVersion } from '../../../../../lib/admin/android-release';
import { Callout, Card, PageHeader } from '../../../../../components/admin/ui';
import { AndroidDownloadLink } from '../../../../../components/admin/android-download-link';

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export default async function AndroidAppPage() {
  if (!androidAppEnabled()) notFound();
  await requireIdentity();
  const [release, userAgent] = [await currentAndroidRelease(), (await headers()).get('user-agent')];
  const installed = installedAppVersion(userAgent);
  const update = release && installed ? compareVersions(release.version, installed) > 0 : false;
  return (
    <>
      <PageHeader title="Android app" description="Install the Al Mina Admin app on a staff phone so new orders ring even when the screen is off." />
      {installed ? (
        <Callout tone={update ? 'warning' : 'neutral'} role="status">
          <p>{!release ? `You are using app version ${installed}.` : update ? `You are using app version ${installed}. Version ${release.version} is available.` : `You are using app version ${installed}, the newest version.`}</p>
          {update ? <p>To update, open Chrome on this phone, go to this page, sign in and tap Download. Then open the file to install it over the old version. You stay signed in.</p> : null}
        </Callout>
      ) : null}
      {release ? (
        <Card title={`Version ${release.version}`} description={`${megabytes(release.size)}${release.publishedAt ? ` · published ${new Date(release.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' })}` : ''}`}>
          {installed ? null : <AndroidDownloadLink />}
          {release.sha256 ? (
            <p className="mt-3 text-sm">File checksum (SHA-256), to compare if you want to be sure it is the right file:<br /><code className="break-all text-xs">{release.sha256}</code></p>
          ) : null}
        </Card>
      ) : (
        <Callout tone="warning" role="status"><p>The app is not available to download yet. Ask the person who looks after the website.</p></Callout>
      )}
      <Card title="How to install">
        <ol className="grid list-decimal gap-2 pl-5">
          <li>On the phone, open Chrome, go to this page and sign in.</li>
          <li>Tap <strong>Download app</strong>. If Chrome says the file may be harmful, tap <strong>Download anyway</strong>: it is our own app, not from the Play Store.</li>
          <li>Open the downloaded file. The first time, Android asks to allow installs from Chrome: turn on <strong>Allow from this source</strong>, then go back and tap <strong>Install</strong>.</li>
          <li>If Play Protect asks, tap <strong>More details</strong>, then <strong>Install anyway</strong>.</li>
          <li>Open <strong>Al Mina Admin</strong>, sign in with your own staff account, and allow notifications when asked.</li>
        </ol>
        <p className="mt-3 text-sm">After installing, you can switch off “Install unknown apps” for Chrome again. New versions install over the old one and keep you signed in.</p>
      </Card>
    </>
  );
}
