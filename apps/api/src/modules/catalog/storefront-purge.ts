import { createHmac } from 'node:crypto';

/** Asks the storefront to refresh its cached public pages after the API changed price or stock on its own (for example a Stripe
 *  restock). Signed with CATALOG_PURGE_SECRET; the storefront verifies it in lib/catalog/revalidation.ts. Best effort: a failed
 *  call never fails the committed write, and the storefront's own revalidate window bounds how stale a page can get. */
export type PurgeKind = 'products' | 'categories';
export async function purgeStorefront(kind: PurgeKind, source: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch, now = Date.now()) {
  const secret = source.CATALOG_PURGE_SECRET, origin = source.WEB_ORIGIN ?? source.GROWTH_WEB_ORIGIN;
  if (!secret || secret.length < 32 || !origin) return false;
  const body = JSON.stringify({ kind }), timestamp = String(Math.floor(now / 1000));
  const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  try {
    const response = await fetcher(new URL('/api/catalog/revalidate', origin), {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json', 'x-almina-purge-timestamp': timestamp, 'x-almina-purge-signature': signature },
    });
    // A refusal (401 for a secret mismatch, 429 from a firewall) must leave a trace; the status code is the only detail logged.
    if (!response.ok) console.error('Storefront cache refresh was refused with status', response.status);
    return response.ok;
  } catch { console.error('Storefront cache refresh request failed'); return false; }
}
