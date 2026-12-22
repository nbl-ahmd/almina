import 'server-only';
import { cookies, headers } from 'next/headers';
import { apiErrorSchema, successSchema, vatReceiptSchema, type VatReceipt } from '@almina/contracts';
import { getWebEnvironment } from './env';
import { sessionHeader } from './admin/gateway';
import { visitorIdentity } from '@almina/config/web-identity';

export type ReceiptResult = { kind: 'ok'; receipt: VatReceipt } | { kind: 'not-ready' | 'details-missing' | 'sign-in' | 'not-found' | 'unavailable' };

/** Reads a VAT receipt on the server, so the receipt is rendered complete and printable without client fetching.
 *  The API applies the reader's scope (own orders, branch orders, or a keyed guest link). */
async function read(path: string, cookie: string): Promise<ReceiptResult> {
  const env = getWebEnvironment();
  try {
    const response = await fetch(new URL('/api/v1' + path, env.API_ORIGIN), {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Accept: 'application/json', origin: env.WEB_ORIGIN, 'x-csrf-protection': '1', 'x-invoice-version': '2', ...(cookie ? { cookie } : {}), ...visitorIdentity(await headers()) },
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const parsed = successSchema(vatReceiptSchema).safeParse(body);
      return parsed.success ? { kind: 'ok', receipt: parsed.data.data } : { kind: 'unavailable' };
    }
    const code = apiErrorSchema.safeParse(body);
    if (response.status === 409 && code.success && code.data.error.code === 'RECEIPT_NOT_READY') return { kind: 'not-ready' };
    if (response.status === 409 && code.success && code.data.error.code === 'RECEIPT_DETAILS_MISSING') return { kind: 'details-missing' };
    if (response.status === 401) return { kind: 'sign-in' };
    if (response.status === 404 || response.status === 403 || response.status === 400) return { kind: 'not-found' };
    return { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function customerReceipt(orderId: string): Promise<ReceiptResult> {
  const env = getWebEnvironment(), name = env.APP_ENV === 'development' ? 'almina_customer' : '__Host-almina_customer';
  const values = (await cookies()).getAll(name);
  const token = values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]!.value) ? values[0]!.value : null;
  if (!token) return { kind: 'sign-in' };
  return read('/customers/orders/' + encodeURIComponent(orderId) + '/receipt', name + '=' + token);
}
export const guestReceipt = (token: string) => read('/receipts/' + encodeURIComponent(token), '');
export async function staffReceipt(id: string): Promise<ReceiptResult> {
  return read('/admin/orders/' + id + '/receipt', await sessionHeader());
}
