import type { Request, RequestHandler, Response } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { gatewayHeader, readGatewayToken } from '@almina/config/gateway';

/** Read allowance of the web server's own requests (cached catalogue and content reads on behalf of every visitor),
 *  as a multiple of one client's limit. Never applied to sign-in. */
export const webServerAllowance = 10;
type Caller = { address?: string; server: boolean };

/** Decides once, before any limiter, who a request is for. Anything unsigned keeps the connecting address. */
export function identifyCaller(secret: string | undefined): RequestHandler {
  return (req, res, next) => {
    const caller = secret ? readGatewayToken(secret, req.headers[gatewayHeader]) : undefined;
    if (caller) res.locals.caller = (caller.kind === 'visitor' ? { address: caller.address, server: false } : { server: true }) satisfies Caller;
    next();
  };
}
/** The visitor's address when the web app vouched for one, otherwise the connecting address. */
export function callerAddress(req: Request, res: Response): string | undefined {
  return (res.locals.caller as Caller | undefined)?.address ?? req.ip;
}
export function callerKey(req: Request, res: Response): string {
  const key = ipKeyGenerator(callerAddress(req, res) ?? '');
  return (res.locals.caller as Caller | undefined)?.server ? `web:${key}` : key;
}
export function readAllowance(limit: number) {
  return (_req: Request, res: Response) => (res.locals.caller as Caller | undefined)?.server ? limit * webServerAllowance : limit;
}
