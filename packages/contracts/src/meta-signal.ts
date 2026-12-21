/** What the browser may hand the order for a server-side Meta (Conversions API) purchase. The browser attaches it only when the shopper
 *  allowed analytics, sent no privacy signal, and the pixel is configured; no block means nothing is ever sent to Meta.
 *  Like marketing attribution it can never affect pricing, stock, idempotency or whether an order succeeds: bad input is dropped, never refused. */
export type MetaSignal = { eventId: string; fbp?: string; fbc?: string };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Meta's browser ids: `fb.<subdomain index>.<creation time in ms>.<random>` (the click id ends in the ad click's own text).
const browserId = /^fb\.[0-2]\.\d{10,13}\.[A-Za-z0-9_-]{1,200}$/;

export function metaSignal(value: unknown): MetaSignal | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  if (typeof input.eventId !== 'string' || !uuid.test(input.eventId)) return undefined;
  const fbp = typeof input.fbp === 'string' && browserId.test(input.fbp) ? input.fbp : undefined;
  const fbc = typeof input.fbc === 'string' && browserId.test(input.fbc) ? input.fbc : undefined;
  return { eventId: input.eventId, ...(fbp ? { fbp } : {}), ...(fbc ? { fbc } : {}) };
}
