import { staffDtoSchema, successSchema } from '@almina/contracts';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { catalogContentTags } from './cache-policy';
import { visitorCallerHeaders } from '../server/api-caller';

const inputSchema = z.object({ kind: z.enum(['categories', 'banners', 'products', 'growth']) }).strict();
export class RevalidationRejected extends Error {
  constructor(readonly status: number) { super('Catalog revalidation rejected'); }
}
// The API signs its own purges (a Stripe restock, for example) with a shared secret. Only product and category pages can be
// refreshed this way, a request older than five minutes is refused, and a replay only refreshes a cache.
const signedKinds = new Set(['products', 'categories']);
export function verifyPurgeSignature(secret: string | undefined, timestamp: string | null, signature: string | null, body: string, now = Date.now()) {
  if (!secret || secret.length < 32 || !timestamp || !signature || !/^\d{9,12}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
export async function authorizeCatalogRevalidation(request: Request, environment: { WEB_ORIGIN: string; API_ORIGIN: string }, fetcher: typeof fetch = fetch, secret: string | undefined = process.env.CATALOG_PURGE_SECRET) {
  const signed = request.headers.get('x-almina-purge-signature') !== null;
  if (!signed && (request.headers.get('origin') !== environment.WEB_ORIGIN || request.headers.get('x-csrf-protection') !== '1')) throw new RevalidationRejected(403);
  const cookie = request.headers.get('cookie');
  if (!signed && !cookie) throw new RevalidationRejected(401);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new RevalidationRejected(415);
  // Stream-limit even chunked requests; a declared length is insufficient.
  const reader = request.body?.getReader();
  if (!reader) throw new RevalidationRejected(400);
  const parts: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1024) { await reader.cancel(); throw new RevalidationRejected(413); }
    parts.push(value);
  }
  const text = Buffer.concat(parts).toString('utf8');
  if (signed && !verifyPurgeSignature(secret, request.headers.get('x-almina-purge-timestamp'), request.headers.get('x-almina-purge-signature'), text)) throw new RevalidationRejected(401);
  let input: z.infer<typeof inputSchema>;
  try { input = inputSchema.parse(JSON.parse(text)); }
  catch { throw new RevalidationRejected(400); }
  if (signed) {
    if (!signedKinds.has(input.kind)) throw new RevalidationRejected(403);
    return catalogContentTags[input.kind];
  }
  if (!cookie) throw new RevalidationRejected(401);
  let response: Response;
  try {
    response = await fetcher(new URL('/api/v1/auth/me', environment.API_ORIGIN), {
      headers: { ...visitorCallerHeaders(request.headers), Cookie: cookie, Accept: 'application/json' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    });
  } catch { throw new RevalidationRejected(503); }
  if (!response.ok) throw new RevalidationRejected(response.status === 401 ? 401 : 503);
  try {
    const identity = successSchema(staffDtoSchema).parse(await response.json());
    if (identity.data.role !== 'admin') throw new RevalidationRejected(403);
  } catch (error) {
    if (error instanceof RevalidationRejected) throw error;
    throw new RevalidationRejected(503);
  }
  return catalogContentTags[input.kind];
}
