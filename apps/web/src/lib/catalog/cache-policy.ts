// Only public presentation content may use the persistent data cache. Search, cart, checkout, store status, staff and customer reads
// always come from the API. Public pages that show prices and stock are cached at the edge by tag (lib/public-cache.ts) and
// purged when staff change them; checkout never reads a price or stock from them. See docs/migration/BANDWIDTH_OPTIMIZATION_2026-11-26.md.
export const catalogContentTags = { categories: 'catalog:categories', banners: 'catalog:banners', products: 'catalog:products', growth: 'storefront:growth' } as const;
// Categories and banners carry no price or stock. Saves made through the website purge their tag at once; a change made
// any other way shows within this many seconds.
export const contentCacheSeconds = 600;
export function catalogReadPolicy(path: string, content = false) {
  const tags = content ? ({ '/api/category': [catalogContentTags.categories], '/api/banners': [catalogContentTags.banners],
    // Which subcategories have products on sale changes with products, so a product save refreshes the hierarchy too.
    '/api/taxonomy': [catalogContentTags.categories, catalogContentTags.products] } as Record<string, string[]>)[path] : undefined;
  return tags ? { cache: 'force-cache' as const, next: { revalidate: contentCacheSeconds, tags } }
    : { cache: 'no-store' as const };
}
/** Seconds a browse list or published storefront content may be reused (CATALOG_CACHE_SECONDS, 0 to 300; 0 turns it off).
 *  Browse cards show price and stock: staff saves, orders placed or cancelled through the website purge them at once. */
export function storefrontCacheSeconds(raw = process.env.CATALOG_CACHE_SECONDS): number {
  if (raw === undefined || raw === '') return 300;
  const seconds = Number(raw);
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 300 ? seconds : 300;
}
/** A bounded cache for browse lists and published content. The current time window is part of the cache key, so an entry is
 *  never served after its window ends (no stale-while-revalidate: a quiet page cannot show hours-old stock). Staff changes
 *  made through the website purge the tag at once. */
export function windowedReadPolicy(tag: string, seconds = storefrontCacheSeconds(), now = Date.now()) {
  if (!seconds) return { cache: 'no-store' as const };
  return { cache: 'force-cache' as const, next: { revalidate: seconds, tags: [tag] }, headers: { 'x-almina-cache-window': String(Math.floor(now / (seconds * 1000))) } };
}
/** A second read for a cached page whose first answer was degraded. A cached page may not use `no-store` (Next fails the render),
 *  so this has its own cache key and the shortest lifetime, which also makes the page regenerate again straight away. */
export function retryReadPolicy(tag: string, now = Date.now()) {
  return { cache: 'force-cache' as const, next: { revalidate: 1, tags: [tag] }, headers: { 'x-almina-cache-window': `retry-${now}` } };
}
