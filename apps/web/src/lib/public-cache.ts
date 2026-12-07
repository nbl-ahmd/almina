import { localeCookie } from './i18n';
import { storefrontCacheSeconds } from './catalog/cache-policy';
/** Cacheable public pages (see docs/migration/PUBLIC_PAGE_CACHING_SPIKE_2026-12-06.md).
 *  Each has an internal per-locale twin under this prefix. next.config rewrites the public URL to the twin by the language
 *  cookie, so the address the shopper sees never changes, and a CDN that keys on the resolved path holds one entry per locale.
 *  The switch is PUBLIC_PAGE_CACHE=1 at build time: without it no rewrite exists and every page renders per request. */
export const publicCachePrefix = '/edge';
/** A public page with a cacheable twin. `contentQueryKeys` are the query keys that change what the page shows: a request carrying any
 *  of them is not served from the twin (it renders per request, with the nonce policy), because the twin never reads the query.
 *  Other keys (utm_*, fbclid) cannot change the page and share the twin. */
export type CachedPublicRoute = { path: string; contentQueryKeys: readonly string[] };
/** Add a route only after its twin renders without reading the request and the guards in the smoke test cover it. */
export const cachedPublicRoutes: readonly CachedPublicRoute[] = [
  { path: '/about', contentQueryKeys: [] },
  { path: '/privacy', contentQueryKeys: [] },
  { path: '/terms', contentQueryKeys: [] },
  { path: '/returns', contentQueryKeys: [] },
  { path: '/shipping', contentQueryKeys: [] },
  { path: '/brands', contentQueryKeys: [] },
  // The rail picks a main category with ?group=.
  { path: '/categories', contentQueryKeys: ['group'] },
];
export const cachedPublicPaths: readonly string[] = cachedPublicRoutes.map(route => route.path);
/** The switch is PUBLIC_PAGE_CACHE=1, and only while shared catalogue reads are on: with CATALOG_CACHE_SECONDS=0 those reads are
 *  uncached, which a page that must not read the request cannot tolerate. */
export function publicCacheEnabled(env: Record<string, string | undefined>): boolean {
  return env.PUBLIC_PAGE_CACHE === '1' && storefrontCacheSeconds(env.CATALOG_CACHE_SECONDS) > 0;
}
/** True when this request is served from a twin: the path has one and no content-changing query key is present. The proxy and the
 *  rewrite rules both follow this definition, so the policy a response gets always matches the page that renders it. */
export function isCachedPublicRequest(env: Record<string, string | undefined>, method: string, pathname: string, search: URLSearchParams): boolean {
  if (!publicCacheEnabled(env) || !['GET', 'HEAD'].includes(method)) return false;
  const route = cachedPublicRoutes.find(item => item.path === pathname);
  return Boolean(route) && route!.contentQueryKeys.every(key => !search.has(key));
}
export function isPublicCacheInternalPath(pathname: string): boolean {
  return pathname === publicCachePrefix || pathname.startsWith(`${publicCachePrefix}/`);
}
/** Rewrites for next.config `beforeFiles`: Arabic when the language cookie says so, English otherwise. Only the language cookie is
 *  read; no other cookie can select or alter the variant. */
export function publicCacheRewrites(env: Record<string, string | undefined>) {
  if (!publicCacheEnabled(env)) return [];
  return cachedPublicRoutes.flatMap(({ path, contentQueryKeys }) => {
    const missing = contentQueryKeys.map(key => ({ type: 'query' as const, key }));
    return [
      { source: path, has: [{ type: 'cookie' as const, key: localeCookie, value: 'ar' }], ...(missing.length ? { missing } : {}), destination: `${publicCachePrefix}/ar${path}` },
      { source: path, ...(missing.length ? { missing } : {}), destination: `${publicCachePrefix}/en${path}` },
    ];
  });
}
