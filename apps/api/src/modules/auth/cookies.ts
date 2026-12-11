import type { Request } from 'express';
import type { ErrorCode } from '@almina/contracts';
import { HttpError } from '../../errors.js';
const hour = 60 * 60 * 1000;
/** A staff session ends after `idleMs` without use, or `absoluteMs` after sign-in, whichever comes first. Store logins stay signed in
 *  across shifts on a counter computer; administrators, who can change anything, get shorter limits. */
export function sessionPolicy(user: { accountType?: string | undefined }) {
  return user.accountType === 'branch' ? { idleMs: 12 * hour, absoluteMs: 7 * 24 * hour } : { idleMs: 8 * hour, absoluteMs: 24 * hour };
}
/** The longest any session can last: the browser keeps the cookie that long, the server enforces idleness and the cap itself. */
export const sessionLifetimeMs = sessionPolicy({ accountType: 'branch' }).absoluteMs;
export function cookieOptions(development = false, maxAgeMs: number = sessionPolicy({}).absoluteMs) {
  return { httpOnly: true as const, secure: !development, sameSite: 'lax' as const, path: '/', maxAge: maxAgeMs };
}
export function cookieName(development = false) { return development ? 'almina_session' : '__Host-almina_session'; }
export function readSessionCookie(headers: { cookie?: string | undefined }, development = false): string | undefined {
  const name = cookieName(development);
  const cookies = String(headers.cookie ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith(`${name}=`));
  if (cookies.length !== 1) return undefined;
  const token = cookies[0]!.slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}
export function verifyBrowserMutation(req: Pick<Request, 'headers'>, origins: readonly string[],
  error: (status: number, code: ErrorCode) => Error = (status, code) => new HttpError(status, code)) {
  if (typeof req.headers.origin !== 'string' || !origins.includes(req.headers.origin) || req.headers['x-csrf-protection'] !== '1'
    || req.headers['sec-fetch-site'] === 'cross-site') throw error(403, 'FORBIDDEN');
}
