import { z } from 'zod';
import { searchUsageAllowed } from '../search/attribution';
import { orderSourceAllowed } from '../attribution/order-source';

/** `definite` means the server refused the request, so nothing was committed. */
export class CheckoutFailure extends Error {
  constructor(readonly code: string, readonly definite: boolean, readonly status = 0) { super(code); }
}

export async function sendCheckoutRequest(path: string, body: unknown) {
  let response: Response;
  try { response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1',...(searchUsageAllowed()?{'X-Search-Consent':'1'}:{}),...(orderSourceAllowed()?{'X-Order-Source-Consent':'1'}:{}) },
    credentials: 'same-origin', cache: 'no-store', body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }); }
  catch { throw new CheckoutFailure('SERVICE_UNAVAILABLE', false); }
  let data: unknown;
  try { data = await response.json(); } catch { throw new CheckoutFailure('SERVICE_UNAVAILABLE', false, response.status); }
  if (!response.ok) {
    const code = z.object({ error: z.object({ code: z.string() }) }).safeParse(data);
    throw new CheckoutFailure(code.success ? code.data.error.code : 'SERVICE_UNAVAILABLE', response.status >= 400 && response.status < 500, response.status);
  }
  return data;
}
