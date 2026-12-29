import type { Db } from 'mongodb';
import { publicBrands } from '../growth/home-layout.js';
import { retainedCatalogQuery, retainedProductList } from '../catalog/compatibility-reads.js';
import { searchConfiguration } from '../search/runtime.js';
import { catalogueVocabulary } from '../search/vocabulary.js';

/** Makes the first reads a storefront page needs before the server accepts visitors, so the first shoppers after a release do not wait
 *  for database connections to open. Read-only, bounded, and never a reason not to start: `ready` counts what succeeded. */
export async function warmStorefront(db: Db, timeoutMs = 10000): Promise<{ ready: number; of: number; durationMs: number }> {
  const started = performance.now();
  const reads = [
    () => searchConfiguration(db).catch(() => searchConfiguration(db)),
    () => catalogueVocabulary(db),
    () => publicBrands(db),
    () => retainedProductList(db, retainedCatalogQuery({ groupFamilies: 'true', disabledCat: 'false' }, 'products'), false, true),
  ];
  let ready = 0, timer: NodeJS.Timeout | undefined;
  const all = Promise.allSettled(reads.map(async read => { await read(); ready++; }));
  await Promise.race([all, new Promise(resolve => { timer = setTimeout(resolve, timeoutMs); })]);
  clearTimeout(timer);
  return { ready, of: reads.length, durationMs: Math.round(performance.now() - started) };
}
