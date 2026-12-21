// How the storefront's server tells the API who it is calling for. Every web-to-API request leaves from the same few
// hosting addresses, so without this the API's per-address quota is one allowance for the whole shop. Both headers are
// ignored unless the key matches, and nothing is sent while WEB_API_SHARED_SECRET is unset. Server code only.
export const webKeyHeader = 'x-almina-web-key';
export const visitorHeader = 'x-almina-client-ip';
/** The shopper's browser string, forwarded only on a checkout that carries a consented Meta block. */
export const visitorAgentHeader = 'x-almina-client-ua';

type Source = Readonly<Record<string, string | undefined>>;

/** A short or malformed value switches the handoff off instead of taking the service down. */
export function readWebApiSecret(value: string | undefined) {
  return value && /^[A-Za-z0-9_+/=-]{32,200}$/.test(value) ? value : undefined;
}

/** For reads shared between visitors. Never names a visitor: Next.js keys its fetch cache on request headers. */
export function serverIdentity(source: Source = process.env): Record<string, string> {
  const secret = readWebApiSecret(source.WEB_API_SHARED_SECRET);
  return secret ? { [webKeyHeader]: secret } : {};
}

/** For `no-store` calls made on behalf of one browser request. The address is taken only on Vercel, which overwrites
 *  these headers, so a visitor cannot choose their own. Never use it on a cached read. */
export function visitorIdentity(incoming: { get(name: string): string | null }, source: Source = process.env): Record<string, string> {
  const identity = serverIdentity(source);
  if (!identity[webKeyHeader] || source.VERCEL !== '1') return identity;
  const address = (incoming.get('x-vercel-forwarded-for') ?? incoming.get('x-real-ip'))?.trim();
  return address && /^[0-9A-Fa-f.:]{2,45}$/.test(address) ? { ...identity, [visitorHeader]: address } : identity;
}
