import { getWebEnvironment } from '../../../lib/server/env';
import { guidesData } from '../../../lib/guides/generated';
import { guidePolicy } from '../../../lib/guides/csp';

/** Serves the pre-built guide pages. Reached only through next.config's rewrites from /guides, /<guide> and /llms.txt; proxy.ts answers
 *  404 to anyone who asks for /guide-pages directly, so each page has exactly one public address. */
const pages: Record<string, string> = { hub: guidesData.hub, ...Object.fromEntries(Object.entries(guidesData.pages).map(([slug, page]) => [slug, page.html])) };
const cache = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';
function respond(name: string, head: boolean) {
  const production = getWebEnvironment().APP_ENV === 'production';
  const keep = production ? {} : { 'X-Robots-Tag': 'noindex, nofollow' };
  if (name === 'llms') return new Response(head ? null : guidesData.llms, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': cache, ...keep } });
  const html = Object.hasOwn(pages, name) ? pages[name]! : null;
  if (html === null) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(head ? null : html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache, 'Content-Security-Policy': guidePolicy(html, production), ...keep } });
}
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) { return respond((await params).name, false); }
export async function HEAD(_request: Request, { params }: { params: Promise<{ name: string }> }) { return respond((await params).name, true); }
