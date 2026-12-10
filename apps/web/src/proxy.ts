import { isDataRequest, dataContentSecurityPolicy } from './lib/security/request-work';
import { isCrawlerRefusalPath, isScannerPath, isSearchPage, refusedAsCrawler, refusedOnSearch } from './lib/security/search-bots';
import {googleCommerceConfiguration} from './lib/google/commerce';
import { merchantWidgetPaths } from './lib/google/widget';
import { readWebEnvironment } from '@almina/config/env';
import { randomBytes } from 'node:crypto';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { legacyAdminDestination } from './lib/admin/redirects';
import { hasDuplicateQuery, indexingQuery, isPublicPath } from './lib/seo';
import { stylesheetPolicy } from './lib/security/stylesheet-policy';
import { signInPath } from './lib/account/signin-path';
import { legacyMediaTarget } from './lib/catalog/legacy-media';
import { mediaOrigin, mediaTarget } from './lib/catalog/image-delivery';
import { cachedRouteFor, isPublicCacheInternalPath, knownHeader } from './lib/public-cache';
import { knownProductPaths, knownPublicPaths } from './lib/public-cache-known';
import { scriptPolicy } from './lib/security/script-policy';
import { isAdminHost, shopDestination } from './lib/security/admin-origin';
import { analyticsAssetsOrigin } from './lib/analytics/policy';
import { localeCookie } from './lib/i18n';
import { isGuideInternalPath, isGuidePath } from './lib/guides/paths';
export async function proxy(request: NextRequest, event?: NextFetchEvent) {
  const isMediaHost = request.nextUrl.hostname === new URL(mediaOrigin).hostname;
  if (request.nextUrl.pathname.startsWith('/media/') || isMediaHost) {
    const reject = (status: number) => new NextResponse(null, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    if (!['GET', 'HEAD'].includes(request.method)) return reject(405);
    if (isMediaHost && request.nextUrl.pathname === '/robots.txt') {
      return new NextResponse('User-agent: *\nAllow: /media/\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=3600' } });
    }
    if (legacyMediaTarget(request.nextUrl.pathname)) return NextResponse.next();
    if (request.nextUrl.search) return reject(404);
    const target = mediaTarget(request.nextUrl.pathname, readWebEnvironment(process.env).CLOUDINARY_CLOUD_NAME);
    if (!target) return reject(404);
    // The raster handler sets cache headers only after validating a successful response.
    return NextResponse.next();
  }
  if (legacyMediaTarget(request.nextUrl.pathname)) return NextResponse.next();
  if (isScannerPath(request.nextUrl.pathname)) {
    return new NextResponse('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' } });
  }
  const refuse = (message: string) => new NextResponse(message, { status: 403, headers: {
    'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' } });
  // robots.txt asks crawlers to stay away; this refuses the ones that come anyway, before any page renders or search runs.
  const userAgent = request.headers.get('user-agent');
  if (refusedAsCrawler(userAgent) && isCrawlerRefusalPath(request.nextUrl.pathname)) return refuse('This site is not available to this crawler.\n');
  if (isSearchPage(request.nextUrl.pathname) && refusedOnSearch(userAgent)) return refuse('Search is not available to automated clients.\n');
  // The guide pages are fixed files with their own hash-based policy and cache headers, set where they are served. Their internal
  // handler is reached only through next.config's rewrite, which runs after this proxy, never by URL.
  if (isGuideInternalPath(request.nextUrl.pathname)) return new NextResponse('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  if (request.headers.get('sec-fetch-dest') === 'document' && !legacyAdminDestination(request.nextUrl.pathname)) {
    const shop = shopDestination(request, readWebEnvironment(process.env));
    // Next turns a redirect to its own host into a relative one, which would loop, so that case is served instead.
    if (shop && shop.host !== request.nextUrl.host) return NextResponse.redirect(shop, { status: 307, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  }
  if (isGuidePath(request.nextUrl.pathname)) return NextResponse.next();
  const destination = legacyAdminDestination(request.nextUrl.pathname);
  if (destination) {
    const target = new URL(destination, request.url);
    for (const [key, value] of request.nextUrl.searchParams) if (!target.searchParams.has(key)) target.searchParams.set(key, value);
    const response = NextResponse.redirect(target, 307);
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  if (isDataRequest(request.nextUrl.pathname)) {
    const response = NextResponse.next();
    response.headers.set('Content-Security-Policy', dataContentSecurityPolicy);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    if (request.nextUrl.pathname === '/api' || request.nextUrl.pathname.startsWith('/api/')) {
      // The category menu is public and identical for everyone, so its own handler decides how long it is reused.
      if (request.nextUrl.pathname !== '/api/category-menu') response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    if (process.env.APP_ENV !== 'production') response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    // XML handlers decide successful caching; errors remain uncached.
    return response;
  }
  // The internal per-locale twins of cacheable pages are reached only through next.config's rewrite, which runs after this proxy, never by URL.
  if (isPublicCacheInternalPath(request.nextUrl.pathname)) return new NextResponse('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' } });
  const environment = readWebEnvironment(process.env);
  // Address families (/categories/:slug, /brands/:slug) use a twin only for addresses the catalogue has; the check is skipped for everything else.
  const candidate = cachedRouteFor(process.env, request.method, request.nextUrl.pathname, request.nextUrl.searchParams, 'assume');
  const known = !candidate?.known ? null : candidate.known === 'products' ? await knownProductPaths(environment.API_ORIGIN, fetch, Date.now(), promise => event?.waitUntil(promise)) : await knownPublicPaths({ api: environment.API_ORIGIN, legacy: environment.LEGACY_API_ORIGIN });
  const route = candidate?.known ? cachedRouteFor(process.env, request.method, request.nextUrl.pathname, request.nextUrl.searchParams, known) : candidate;
  const cacheable = route !== null;
  const apiMediaOrigin = new URL(environment.LEGACY_API_ORIGIN).origin;
  // Cacheable pages are shared between visitors, so they carry no nonce: their script policy allows inline scripts instead.
  const nonce = cacheable ? null : randomBytes(16).toString('base64');
  const development = process.env.NODE_ENV === 'development';
  const googleCommerce = googleCommerceConfiguration(process.env);
  const googlePage = googleCommerce.survey && ['/checkout','/checkout/stripe'].includes(request.nextUrl.pathname) || googleCommerce.widget && merchantWidgetPaths.includes(request.nextUrl.pathname);
  const googleConnections = googlePage ? ' https://apis.google.com https://www.google.com https://www.gstatic.com' : '';
  const signInPage = signInPath.test(request.nextUrl.pathname);
  // Analytics is a storefront connection only; staff and wholesale screens cannot reach the provider.
  const analyticsAssets = analyticsAssetsOrigin(environment.POSTHOG_HOST);
  const analyticsOrigin = environment.POSTHOG_PROJECT_KEY && !/^\/(admin|wholesale)(\/|$)/.test(request.nextUrl.pathname) ? ` ${environment.POSTHOG_HOST}${analyticsAssets ? ` ${analyticsAssets}` : ''}` : '';
  const google4 = Boolean(analyticsOrigin && environment.GA4_MEASUREMENT_ID);
  const ga4Connections = google4 ? ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com' : '';
  const ga4Images = google4 ? ' https://*.google-analytics.com https://www.googletagmanager.com' : '';
  const frameOrigins = [...(signInPage ? ['https://accounts.google.com'] : []), ...(googlePage ? ['https://www.google.com', 'https://apis.google.com'] : [])];
  const policy = [
    "default-src 'self'",
    // A nonce or 'strict-dynamic' makes browsers ignore 'unsafe-inline', so the cacheable policy has neither.
    scriptPolicy(nonce, development, [...(google4 ? ['https://www.googletagmanager.com'] : []), ...(googlePage ? ['https://apis.google.com', 'https://www.google.com', 'https://www.gstatic.com'] : [])]),
    stylesheetPolicy(nonce, environment.APP_ENV, process.env.NODE_ENV, request.nextUrl.pathname === '/admin/marketing', true)+(signInPage?' https://accounts.google.com/gsi/style':''),
    "style-src-attr 'unsafe-inline'", // next/image uses generated style attributes; scripts retain strict nonces.
    `img-src 'self' data: blob: https://tile.openstreetmap.org https://cdn.alminapharmacy.com ${apiMediaOrigin}${environment.CLOUDINARY_CLOUD_NAME ? ` https://res.cloudinary.com/${environment.CLOUDINARY_CLOUD_NAME}/image/upload/` : ''}${ga4Images}`,
    "font-src 'self'", ...(request.nextUrl.pathname.startsWith("/admin") ? ["worker-src 'self'"] : []), ...(frameOrigins.length ? [`frame-src ${frameOrigins.join(' ')}`] : []), `connect-src 'self'${request.nextUrl.pathname.startsWith('/admin') ? ` ${apiMediaOrigin}${environment.CLOUDINARY_CLOUD_NAME ? ' https://api.cloudinary.com' : ''}` : ''}${googleConnections}${analyticsOrigin}${ga4Connections}${signInPage?' https://accounts.google.com':''}${development ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ...(process.env.APP_ENV === 'production' || process.env.APP_ENV === 'staging' ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
  const headers = new Headers(request.headers);
  // Always overwrite untrusted incoming nonce/CSP headers.
  if (nonce) { headers.set('x-nonce', nonce); headers.set('Content-Security-Policy', policy); }
  else { headers.delete('x-nonce'); headers.delete('Content-Security-Policy'); } // a shared page must not receive a caller's nonce
  // An /ar/ address is the Arabic page whatever language the visitor chose before (search engines send no cookie at all), so the
  // page and its shell render in Arabic. Only this request's copy of the language cookie changes; nothing is written back.
  if (/^\/ar(\/|$)/.test(request.nextUrl.pathname)) {
    const others = (headers.get('cookie') ?? '').split(/;\s*/).filter(part => part && !part.startsWith(localeCookie + '='));
    headers.set('cookie', [...others, `${localeCookie}=ar`].join('; '));
  }
  // The rewrite rules for address families look for this; only the check above may set it.
  if (route?.known) headers.set(knownHeader, '1'); else headers.delete(knownHeader);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  if(signInPage)response.headers.set('Cross-Origin-Opener-Policy','same-origin-allow-popups');
  // Cacheable pages keep the cache headers Next gives them; every other page is private.
  if (!cacheable) response.headers.set('Cache-Control', 'private, no-store');
  const indexable = environment.APP_ENV === 'production' && isPublicPath(request.nextUrl.pathname)
    && !hasDuplicateQuery(indexingQuery(request.nextUrl.pathname,Object.fromEntries(request.nextUrl.searchParams)));
  if (!indexable) response.headers.set('X-Robots-Tag', environment.APP_ENV === 'production' && !request.nextUrl.pathname.startsWith('/admin') ? 'noindex, follow' : 'noindex, nofollow');
  if(request.nextUrl.pathname.startsWith('/wholesale'))response.headers.set('X-Robots-Tag','noindex, nofollow');
  // The admin address serves the same app; its copies of shop pages must not be listed beside the shop's own.
  if (isAdminHost(request.headers.get('host'), environment)) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}
// Every excluded path saves a proxy run. Product images (/media/) are validated by their own route handler, including
// on the media host; the rest are fixed public files that need no nonce. The media host's other paths still run here.
export const config = { matcher: ['/((?!_next/static|_next/image|media/|og/|guides-static/|currency/dirham\\.svg$|favicon-16x16\\.png$|maskable-(?:192x192|512x512)\\.png$|admin/manifest\\.webmanifest$|favicon\\.ico$|design/.*\\.(?:png|jpe?g|webp|svg|avif)$|logo\\.png$|product-placeholder\\.svg$|manifest\\.json$|service-worker\\.js$|android-chrome-(?:192x192|512x512)\\.png$|apple-touch-icon\\.png$|favicon-32x32\\.png$|admin/worker\\.js$|templates/recovery-products\\.xlsx$).*)'] };
