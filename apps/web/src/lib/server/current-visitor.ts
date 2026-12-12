import 'server-only';
import { headers } from 'next/headers';
import { gatewaySecret } from '@almina/config/gateway';
import { visitorCallerHeaders } from './api-caller';

/** `visitorCallerHeaders` for the request being rendered. Only for uncached per-visitor work: reading request headers
 *  makes a route dynamic, so it is skipped entirely while the handoff is off. */
export async function currentVisitorHeaders(): Promise<Record<string, string>> {
  return gatewaySecret(process.env.WEB_GATEWAY_SECRET) ? visitorCallerHeaders(await headers()) : {};
}
