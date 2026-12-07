import { localeCookie } from './i18n';
import { storefrontCacheSeconds } from './catalog/cache-policy';
/** Cacheable public pages (see docs/migration/PUBLIC_PAGE_CACHING_SPIKE_2026-12-06.md).
 *  Each has an internal per-locale twin under this prefix. next.config rewrites the public URL to the twin by the language
 *  cookie, so the address the shopper sees never changes, and a CDN that keys on the resolved path holds one entry per locale.
 *  The switch is PUBLIC_PAGE_CACHE=1 at build time: without it no rewrite exists and every page renders per request. */
export const publicCachePrefix = '/edge';
/** A public page with a cacheable twin. `contentQueryKeys` are the query keys that change what the page shows: a request carrying any
 *  of them is not served from the twin (it renders per request, with the nonce policy), because the twin never reads the query.
 *  Other keys (utm_*, fbclid) cannot change the page and share the twin.
 *  `known` marks a one-segment address family (`/categories/:slug`): only addresses the catalogue is known to have are served from a
 *  twin, so a made-up address cannot grow the page cache; everything else renders per request exactly as before. */
export type CachedPublicRoute = { path: string; contentQueryKeys: readonly string[]; known?: 'categories' | 'brands' | 'products' };
/** Query keys the category listing reads (CatalogList). Any of them keeps the request on the per-request page. */
const listingQueryKeys = ['page', 'q', 'brand', 'literal', 'category', 'inStock', 'minPrice', 'maxPrice', 'sort', 'form', 'size', 'audience', 'bodyArea', 'concern', 'feature'] as const;
/** Add a route only after its twin renders without reading the request and the guards in the smoke test cover it. */
export const cachedPublicRoutes: readonly CachedPublicRoute[] = [
  // ?preview=layout shows the saved draft homepage to signed-in admins; it reads their session, so it never uses the twin.
  { path: '/', contentQueryKeys: ['preview'] },
  { path: '/about', contentQueryKeys: [] },
  { path: '/privacy', contentQueryKeys: [] },
  { path: '/terms', contentQueryKeys: [] },
  { path: '/returns', contentQueryKeys: [] },
  { path: '/shipping', contentQueryKeys: [] },
  { path: '/brands', contentQueryKeys: [] },
  // The rail picks a main category with ?group=.
  { path: '/categories', contentQueryKeys: ['group'] },
  { path: '/categories/:slug', contentQueryKeys: listingQueryKeys, known: 'categories' },
  { path: '/brands/:slug', contentQueryKeys: [], known: 'brands' },
  // Only a product's canonical address (the one the sitemap lists) is served from a twin; a renamed or unknown address renders per request.
  { path: '/products/:slug', contentQueryKeys: [], known: 'products' },
];
export const cachedPublicPaths: readonly string[] = cachedPublicRoutes.map(route => route.path);
/** Addresses the catalogue is known to have, by family (see lib/public-cache-known.ts). */
export type KnownPublicPaths = { categories: ReadonlySet<string>; brands: ReadonlySet<string>; products: ReadonlySet<string> };
/** Request header the proxy sets, and the rewrite rules require, for an address that passed the known-address check. The proxy
 *  always sets or deletes it, so a caller cannot supply it. */
export const knownHeader = 'x-almina-edge';
/** The switch is PUBLIC_PAGE_CACHE=1, and only while shared catalogue reads are on: with CATALOG_CACHE_SECONDS=0 those reads are
 *  uncached, which a page that must not read the request cannot tolerate. */
export function publicCacheEnabled(env: Record<string, string | undefined>): boolean {
  return env.PUBLIC_PAGE_CACHE === '1' && storefrontCacheSeconds(env.CATALOG_CACHE_SECONDS) > 0;
}
/** The route a request is served from, or null: the path has a twin, no content-changing query key is present and, for an address
 *  family, the address is known. The proxy and the rewrite rules both follow this definition, so the policy a response gets always
 *  matches the page that renders it. */
export function cachedRouteFor(env: Record<string, string | undefined>, method: string, pathname: string, search: URLSearchParams, known: KnownPublicPaths | 'assume' | null = null): CachedPublicRoute | null {
  if (!publicCacheEnabled(env) || !['GET', 'HEAD'].includes(method)) return null;
  const route = cachedPublicRoutes.find(item => item.known ? new RegExp(`^${item.path.replace(':slug', '[^/]+')}$`).test(pathname) : item.path === pathname);
  if (!route || !route.contentQueryKeys.every(key => !search.has(key))) return null;
  return route.known && known !== 'assume' && !known?.[route.known].has(pathname) ? null : route;
}
export function isCachedPublicRequest(env: Record<string, string | undefined>, method: string, pathname: string, search: URLSearchParams, known: KnownPublicPaths | null = null): boolean {
  return cachedRouteFor(env, method, pathname, search, known) !== null;
}
/** The internal address of a route's twin; the home page's twin is the language folder itself. */
export function twinPath(locale: 'en' | 'ar', path: string) { return path === '/' ? `${publicCachePrefix}/${locale}` : `${publicCachePrefix}/${locale}${path}`; }
export function isPublicCacheInternalPath(pathname: string): boolean {
  return pathname === publicCachePrefix || pathname.startsWith(`${publicCachePrefix}/`);
}
/** Rewrites for next.config `beforeFiles`: Arabic when the language cookie says so, English otherwise. Only the language cookie is
 *  read; no other cookie can select or alter the variant. Address families also require the proxy's known-address header. */
export function publicCacheRewrites(env: Record<string, string | undefined>) {
  if (!publicCacheEnabled(env)) return [];
  return cachedPublicRoutes.flatMap(({ path, contentQueryKeys, known }) => {
    const missing = contentQueryKeys.map(key => ({ type: 'query' as const, key }));
    const gate = known ? [{ type: 'header' as const, key: knownHeader, value: '1' }] : [];
    return [
      { source: path, has: [{ type: 'cookie' as const, key: localeCookie, value: 'ar' }, ...gate], ...(missing.length ? { missing } : {}), destination: twinPath('ar', path) },
      { source: path, ...(gate.length ? { has: gate } : {}), ...(missing.length ? { missing } : {}), destination: twinPath('en', path) },
    ];
  });
}
