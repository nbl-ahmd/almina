import { readCategory, categoryHref } from './catalog/model';
import { brandSlug } from './catalog/merchandising';
import { buildCategoryTree, nodeHref, readTaxonomyData } from './catalog/taxonomy';
import type { KnownPublicPaths } from './public-cache';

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
  const response = await fetcher(url, { headers: { Accept: 'application/json' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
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
  return { categories: paths, brands: new Set(list.flatMap(name => typeof name === 'string' && brandSlug(name) ? [`/brands/${brandSlug(name)}`] : [])) };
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
