import { localeCookie } from './i18n';
/** Cacheable public pages (see docs/migration/PUBLIC_PAGE_CACHING_SPIKE_2026-12-06.md).
 *  Each has an internal per-locale twin under this prefix. next.config rewrites the public URL to the twin by the language
 *  cookie, so the address the shopper sees never changes, and a CDN that keys on the resolved path holds one entry per locale.
 *  The switch is PUBLIC_PAGE_CACHE=1 at build time: without it no rewrite exists and every page renders per request. */
export const publicCachePrefix = '/edge';
/** Public paths that have a cacheable twin. Add a path here only after its twin renders without reading the request. */
export const cachedPublicPaths: readonly string[] = ['/about'];
export function publicCacheEnabled(env: Record<string, string | undefined>): boolean {
  return env.PUBLIC_PAGE_CACHE === '1';
}
export function isCachedPublicPath(env: Record<string, string | undefined>, method: string, pathname: string): boolean {
  return publicCacheEnabled(env) && ['GET', 'HEAD'].includes(method) && cachedPublicPaths.includes(pathname);
}
export function isPublicCacheInternalPath(pathname: string): boolean {
  return pathname === publicCachePrefix || pathname.startsWith(`${publicCachePrefix}/`);
}
/** Rewrites for next.config `beforeFiles`: Arabic when the language cookie says so, English otherwise. Only the language cookie is
 *  read; no other cookie can select or alter the variant. */
export function publicCacheRewrites(env: Record<string, string | undefined>) {
  if (!publicCacheEnabled(env)) return [];
  return cachedPublicPaths.flatMap(path => [
    { source: path, has: [{ type: 'cookie' as const, key: localeCookie, value: 'ar' }], destination: `${publicCachePrefix}/ar${path}` },
    { source: path, destination: `${publicCachePrefix}/en${path}` },
  ]);
}
