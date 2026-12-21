import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { Request } from 'express';
import { ipKeyGenerator, type Options } from 'express-rate-limit';
import type { Logger } from '@almina/config/logger';
import { readWebApiSecret, visitorAgentHeader, visitorHeader, webKeyHeader } from '@almina/config/web-identity';

/** The storefront server's allowance, for each of its addresses, for reads it makes for no particular visitor (page renders, sitemaps). A crawl
 *  of one uncached page a second costs about 300 of these a minute. */
export const webServerLimit = 600;

type LimiterName = 'api' | 'search' | 'legacy' | 'legacy-live';
type Caller = { kind: 'direct' | 'web-visitor' | 'web-server'; key: string };
const digest = (value: string) => createHash('sha256').update(value).digest();

const refusePlainly: Options['handler'] = async (req, res, _next, options) => {
  res.status(options.statusCode);
  const message: unknown = typeof options.message === 'function' ? await options.message(req, res) : options.message;
  if (!res.writableEnded) res.send(message);
};

/** Options for an express-rate-limit quota. Without a configured secret, callers are keyed by address exactly as before.
 *  With one, a request carrying it is counted against the visitor it names, or against a web server allowance of its own,
 *  still one for each connecting address so that a crawl served from one region cannot use up another's.
 *  Sign-in limits deliberately do not use this: they stay keyed by the address that reached the API. */
export function createCallerQuota(options: { secret?: string | undefined; logger?: Logger | undefined; serverLimit?: number | undefined } = {}) {
  const secret = readWebApiSecret(options.secret);
  const expected = secret ? digest(secret) : null;

  const caller = (req: Request): Caller => {
    const offered = req.headers[webKeyHeader];
    if (!expected || typeof offered !== 'string' || !timingSafeEqual(digest(offered), expected)) {
      return { kind: 'direct', key: ipKeyGenerator(req.ip ?? '') };
    }
    const visitor = req.headers[visitorHeader];
    // The same key as a direct call from that address, so going through the storefront never adds a second allowance.
    return typeof visitor === 'string' && isIP(visitor)
      ? { kind: 'web-visitor', key: ipKeyGenerator(visitor) }
      : { kind: 'web-server', key: 'web-server:' + ipKeyGenerator(req.ip ?? '') };
  };

  /** The shopper's own address when the storefront server vouches for it with the shared key, else undefined. Used only to tell Meta
   *  where an order came from; without the key the connecting address is the storefront's host, not the shopper. */
  const visitorAddress = (req: Request): string | undefined => {
    const who = caller(req);
    const header = req.headers[visitorHeader];
    return who.kind === 'web-visitor' && typeof header === 'string' ? header : undefined;
  };

  const visitorAgent = (req: Request): string | undefined => {
    const header = req.headers[visitorAgentHeader];
    return visitorAddress(req) && typeof header === 'string' && header.length <= 400 ? header : undefined;
  };

  function quota(limiter: LimiterName, limit: number, refuse: Options['handler'] = refusePlainly): Partial<Options> {
    const handler: Options['handler'] = (req, res, next, applied) => {
      const seen = (req as Request & { rateLimit?: { used: number; limit: number } }).rateLimit;
      // One line for each bucket and window, so a burst is attributable without a line for every refused request.
      // Only the first path segment is recorded: later segments can carry customer identifiers and one-time tokens.
      if (seen && seen.used === seen.limit + 1) options.logger?.log('warn', 'rate_limited', {
        limiter, caller: caller(req).kind, status: 429,
        route: /^\/api(?:\/v1)?\/[a-z-]{1,30}(?=[/?]|$)/.exec(req.originalUrl)?.[0] ?? '/api',
      });
      return refuse(req, res, next, applied);
    };
    if (!expected) return { limit, handler };
    return { handler, keyGenerator: req => caller(req).key,
      limit: req => caller(req).kind === 'web-server' ? Math.max(limit, options.serverLimit ?? webServerLimit) : limit };
  }
  return Object.assign(quota, { visitorAddress, visitorAgent });
}

export type CallerQuota = ReturnType<typeof createCallerQuota>;
