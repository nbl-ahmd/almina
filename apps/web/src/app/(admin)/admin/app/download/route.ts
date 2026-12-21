import { NextResponse } from 'next/server';
import { currentIdentity } from '../../../../../lib/server/admin/gateway';
import { androidDownload } from '../../../../../lib/server/android-release';

const privateHeaders = {
  'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
};
const text = (message: string, status: number) =>
  new NextResponse(`${message}\n`, { status, headers: { ...privateHeaders, 'Content-Type': 'text/plain; charset=utf-8' } });

/** The app file for signed-in staff. The file is not served from here: staff are sent to a link that GitHub signs for about a minute. */
export async function GET() {
  const decision = await androidDownload((await currentIdentity()) !== null);
  if (decision.kind === 'notFound') return text('Not found', 404);
  if (decision.kind === 'unauthorized') return text('Sign in to download the app.', 401);
  if (decision.kind === 'unavailable') return text('The app is not available to download right now. Please try again later.', 503);
  return new NextResponse(null, { status: 302, headers: { ...privateHeaders, Location: decision.location } });
}
