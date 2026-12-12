// Signed handoff from the web app to the public API: "this request is ours, and this is the visitor it is for".
// Without it every shopper and staff member reaching the API through the web app shares the web server's address, and so
// one rate limit. A plain forwarded-address header is never trusted. Server-only: the secret never reaches a browser.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export const gatewayHeader = 'x-almina-gateway';
// Covers clock drift between the two hosts and a slow cold start; a copied visitor token is useless after it.
const lifetimeSeconds = 120;
export type GatewayCaller = { kind: 'server' } | { kind: 'visitor'; address: string };

/** A short or missing value switches the handoff off: the API then limits by connecting address, as before. */
export function gatewaySecret(value: string | undefined) { return value && value.length >= 32 ? value : undefined; }
const sign = (secret: string, body: string) => `${body};${createHmac('sha256', secret).update(body).digest('base64url')}`;
/** For the web server's own reads. Deliberately constant: it is part of Next's fetch cache key. */
export function serverToken(secret: string) { return sign(secret, 'v1;server'); }
export function visitorToken(secret: string, address: string, now = Date.now()) {
  return sign(secret, `v1;visitor;${Math.floor(now / 1000)};${address}`);
}
export function readGatewayToken(secret: string, value: unknown, now = Date.now()): GatewayCaller | undefined {
  if (typeof value !== 'string' || value.length > 200) return;
  const body = value.slice(0, value.lastIndexOf(';'));
  const expected = Buffer.from(sign(secret, body)), received = Buffer.from(value);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return;
  if (body === 'v1;server') return { kind: 'server' };
  const [version, kind, time, address, ...rest] = body.split(';');
  if (version !== 'v1' || kind !== 'visitor' || rest.length || !address || !isIP(address)
    || !(Math.abs(now / 1000 - Number(time)) <= lifetimeSeconds)) return;
  return { kind: 'visitor', address };
}
