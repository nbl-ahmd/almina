import { readCategory, categoryHref, productPath } from './catalog/model';
import { brandSlug } from './catalog/merchandising';
import { buildCategoryTree, nodeHref, readTaxonomyData } from './catalog/taxonomy';
import type { KnownPublicPaths } from './public-cache';
import { serverIdentity } from '@almina/config/web-identity';

/** The category and brand addresses the catalogue has, for the proxy's check that a request may use a cached twin.
 *  Kept in memory for a minute (the proxy cannot use the data cache). A false "known" costs one cached 404 per address; a false
 *  "unknown" only means that request renders per request, so any doubt resolves to the old behaviour. An unreachable API never
 *  blocks requests: the check is bounded, a failure is remembered briefly, and the last good answer is kept for 15 minutes. */
const freshMs = 60_000, staleMs = 900_000, retryMs = 15_000, timeoutMs = 1500;
type Source = { api: string; legacy: string };
let held: { at: number; value: KnownPublicPaths } | null = null;
let failedAt = 0;
let inflight: Promise<KnownPublicPaths | null> | null = null;

async function json(url: URL, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(url, { headers: { Accept: 'application/json', ...serverIdentity() }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('unavailable');
  return response.json();
}
/** Pure: the known addresses from the three API answers. */
export function knownFrom(categories: unknown, taxonomy: unknown, brands: unknown): KnownPublicPaths {
  const paths = new Set<string>();
  for (const row of Array.isArray(categories) ? categories : []) { const category = readCategory(row); if (category) paths.add(categoryHref(category)); }
  const tree = buildCategoryTree(readTaxonomyData(taxonomy));
  for (const main of tree.mains) { paths.add(nodeHref(main)); for (const section of main.sections) { paths.add(nodeHref(section)); for (const item of section.subcategories) paths.add(nodeHref(item)); } }
  for (const section of tree.unplaced) { paths.add(nodeHref(section)); for (const item of section.subcategories) paths.add(nodeHref(item)); }
  const list = brands && typeof brands === 'object' && 'data' in brands && Array.isArray(brands.data) ? brands.data : [];
  return { categories: paths, products: new Set(), brands: new Set(list.flatMap(name => typeof name === 'string' && brandSlug(name) ? [`/brands/${brandSlug(name)}`] : [])) };
}
async function load(source: Source, fetcher: typeof fetch): Promise<KnownPublicPaths> {
  const [categories, taxonomy, brands] = await Promise.all([
    json(new URL('/api/category', source.legacy), fetcher), json(new URL('/api/taxonomy', source.legacy), fetcher), json(new URL('/api/v1/growth/brands', source.api), fetcher)]);
  return knownFrom(categories, taxonomy, brands);
}
export async function knownPublicPaths(source: Source, fetcher: typeof fetch = fetch, now = Date.now()): Promise<KnownPublicPaths | null> {
  if (held && now - held.at < freshMs) return held.value;
  if (!held || now - held.at >= freshMs) {
    if (now - failedAt < retryMs) return held && now - held.at < staleMs ? held.value : null;
    inflight ??= load(source, fetcher).then(value => { held = { at: now, value }; return value; }, () => { failedAt = now; return null; }).finally(() => { inflight = null; });
    const value = await inflight;
    if (value) return value;
  }
  return held && now - held.at < staleMs ? held.value : null;
}
/** For tests. */
export function resetKnownPublicPaths() { held = null; failedAt = 0; inflight = null; }

/** Product addresses: the canonical path of every product the sitemap lists (the same function the page uses for its own address,
 *  so a path in the set is exactly what the page would not redirect). The list is long, so it is read in pages, kept longer than
 *  the category set, and a product that is new, renamed or unlisted simply renders per request until the next refresh. A product
 *  that was removed since the last refresh renders its own not-found page from the twin, never someone else's content. */
const productFreshMs = 600_000, productStaleMs = 3_600_000, productRetryMs = 15_000, productBudgetMs = 6000, productPageLimit = 60;
let heldProducts: { at: number; value: ReadonlySet<string> } | null = null;
let failedProductsAt = 0;
let inflightProducts: Promise<ReadonlySet<string> | null> | null = null;

/** Pure: the paths in one sitemap page, and the cursor of the next. */
export function productPathsFrom(page: unknown): { paths: string[]; next: string | null } {
  const data = page && typeof page === 'object' && 'data' in page && page.data && typeof page.data === 'object' ? page.data as { items?: unknown; nextCursor?: unknown } : null;
  const items = Array.isArray(data?.items) ? data.items : [];
  const paths = items.flatMap(item => item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string' && typeof (item as { productId?: unknown }).productId === 'string'
    ? [productPath((item as { name: string }).name, (item as { productId: string }).productId)] : []);
  return { paths, next: typeof data?.nextCursor === 'string' ? data.nextCursor : null };
}
async function loadProducts(api: string, fetcher: typeof fetch): Promise<ReadonlySet<string>> {
  const paths = new Set<string>(), deadline = Date.now() + productBudgetMs;
  let cursor: string | null = null;
  for (let page = 0; page < productPageLimit; page++) {
    // Out of time: what was read is still all true, the rest simply renders per request.
    if (page > 0 && Date.now() >= deadline) return paths;
    const url = new URL('/api/v1/catalog/sitemap', api); url.searchParams.set('kind', 'products'); if (cursor) url.searchParams.set('cursor', cursor);
    const response = await fetcher(url, { headers: { Accept: 'application/json', ...serverIdentity() }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(Math.max(200, Math.min(timeoutMs, deadline - Date.now()))) });
    if (!response.ok) throw new Error('unavailable');
    const result = productPathsFrom(await response.json());
    for (const path of result.paths) paths.add(path);
    if (!result.next) return paths;
    cursor = result.next;
  }
  return paths;
}
/** `keepAlive` (the proxy's `event.waitUntil`) lets a refresh finish after the response: a request never waits for a refresh while a
 *  set it can use exists, so the product page's first byte does not depend on the sitemap. Only the very first request on an
 *  instance, with nothing held, waits (bounded). */
export async function knownProductPaths(api: string, fetcher: typeof fetch = fetch, now = Date.now(), keepAlive?: (work: Promise<unknown>) => void): Promise<KnownPublicPaths | null> {
  const wrap = (products: ReadonlySet<string>): KnownPublicPaths => ({ categories: new Set(), brands: new Set(), products });
  if (heldProducts && now - heldProducts.at < productFreshMs) return wrap(heldProducts.value);
  const refresh = () => inflightProducts ??= loadProducts(api, fetcher).then(value => { heldProducts = { at: now, value }; return value; }, () => { failedProductsAt = now; return null; }).finally(() => { inflightProducts = null; });
  if (heldProducts && now - heldProducts.at < productStaleMs) {
    if (now - failedProductsAt >= productRetryMs) { const work = refresh(); if (keepAlive) keepAlive(work); }
    return wrap(heldProducts.value);
  }
  if (now - failedProductsAt < productRetryMs) return null;
  const value = await refresh();
  return value ? wrap(value) : null;
}
export function resetKnownProductPaths() { heldProducts = null; failedProductsAt = 0; inflightProducts = null; }
