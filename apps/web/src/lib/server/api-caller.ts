// Server-only by use: reads WEB_GATEWAY_SECRET. No `server-only` import, so the proxy and unit tests can load it.
import { isIP } from 'node:net';
import { gatewayHeader, gatewaySecret, serverToken, visitorToken } from '@almina/config/gateway';

type Environment = Readonly<Record<string, string | undefined>>;
let reported = false;

function secretFrom(environment: Environment) {
  const secret = gatewaySecret(environment.WEB_GATEWAY_SECRET);
  // Once per process, so a rollout can be confirmed from the logs. Never the secret or an address.
  if (!reported && environment.WEB_GATEWAY_SECRET) {
    reported = true;
    console.info(JSON.stringify({ service: 'web', event: 'web_gateway',
      state: !secret ? 'secret_too_short' : environment.VERCEL === '1' ? 'per_visitor' : 'shared_reads_only_not_on_vercel' }));
  }
  return secret;
}
/** Headers for reads the web server makes for everyone (cached catalogue and content). Stable, so one cache entry. */
export function serverCallerHeaders(environment: Environment = process.env): Record<string, string> {
  const secret = secretFrom(environment);
  return secret ? { [gatewayHeader]: serverToken(secret) } : {};
}
/** Headers for an uncached request made for one visitor. Only on Vercel, and only `x-real-ip`: the address Vercel's own
 *  proxy calculates (what `ipAddress()` in @vercel/functions reads). Without a single address the call goes unsigned and
 *  is limited as before; it never joins the web server's larger allowance. */
export function visitorCallerHeaders(incoming: Headers, environment: Environment = process.env): Record<string, string> {
  const secret = secretFrom(environment);
  const address = environment.VERCEL === '1' ? incoming.get('x-real-ip')?.trim() : undefined;
  return secret && address && isIP(address) ? { [gatewayHeader]: visitorToken(secret, address) } : {};
}
