import { cookies } from 'next/headers';
import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { checkoutInputSchema, quoteInputSchema, quoteDtoSchema, checkoutDtoSchema, apiErrorSchema, stripeCheckoutDtoSchema, stripeStatusInputSchema } from '@almina/contracts';
import { reverseLocationInputSchema, reverseLocationDtoSchema, deliveryCoverageDtoSchema } from '@almina/contracts';
import { getWebEnvironment } from './env';
import { metaSignalPermitted, orderSourcePermitted, sendCheckout } from '../attribution/gateway';
import { revalidateTag } from 'next/cache';
import { catalogContentTags } from '../catalog/cache-policy';
import { serverIdentity, visitorAgentHeader, visitorIdentity } from '@almina/config/web-identity';

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const checkout = checkoutInputSchema.extend({ acceptedQuoteHash: z.string().regex(/^[a-f0-9]{64}$/) });
function failure(status: number, code: string) { return Response.json({ error: { code } }, { status, headers }); }
export async function checkoutRequest(request: Request, quoteOnly: boolean | 'location' | 'coverage' | 'stripe-start' | 'stripe-status' | 'stripe-cancel' = false) {
  const stripeAction = typeof quoteOnly === 'string' && quoteOnly.startsWith('stripe-') ? quoteOnly.slice(7) : null;
  const quoteRequest = quoteOnly === true;
  const coverageOnly = quoteOnly === 'coverage';
  const locationOnly = quoteOnly === 'location' || coverageOnly;
  const env = getWebEnvironment();
  if (stripeAction && !env.STRIPE_TEST_ENABLED && env.APP_ENV!=='production') return failure(404, 'NOT_FOUND');
  if (!env.CHECKOUT_ENABLED) return failure(503, 'COMMERCE_UNAVAILABLE');
  if (request.headers.get('origin') !== env.WEB_ORIGIN || request.headers.get('x-csrf-protection') !== '1'
    || request.headers.get('sec-fetch-site') === 'cross-site') return failure(403, 'FORBIDDEN');
  if (new URL(request.url).search || !request.headers.get('content-type')?.startsWith('application/json')
    || request.headers.get('content-encoding')) return failure(400, 'INVALID_REQUEST');
  try {
    const reader = request.body?.getReader();
    if (!reader) return failure(400, 'INVALID_REQUEST');
    const chunks: Uint8Array[] = []; let length = 0;
    while (true) {
      const part = await reader.read(); if (part.done) break;
      length += part.value.length;
      if (length > 16384) { await reader.cancel(); return failure(413, 'PAYLOAD_TOO_LARGE'); }
      chunks.push(part.value);
    }
    let raw: unknown;
    try { raw = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return failure(400, 'INVALID_REQUEST'); }
    const parsed = (stripeAction && stripeAction !== 'start' ? stripeStatusInputSchema : locationOnly ? reverseLocationInputSchema : quoteRequest ? quoteInputSchema : checkout).safeParse(raw);
    if (!parsed.success) return failure(400, 'INVALID_REQUEST');
    if(!quoteOnly&&'searchAttribution' in parsed.data&&(request.headers.get('x-search-consent')!=='1'||request.headers.get('sec-gpc')==='1'||request.headers.get('dnt')==='1'))delete parsed.data.searchAttribution;
    // Applies to cash/card-on-delivery and card checkout alike; quote and location requests never carry the field.
    if('marketingAttribution' in parsed.data&&!orderSourcePermitted(request.headers,env.ORDER_ATTRIBUTION_ENABLED))delete parsed.data.marketingAttribution;
    // Server-side Meta purchase: the block is dropped unless the switch is on and the request shows no privacy signal; a quote or location call never carries it.
    const metaForwarded = 'metaSignal' in parsed.data && !!parsed.data.metaSignal && metaSignalPermitted(request.headers, env.META_SERVER_EVENTS_ENABLED && !!env.META_PIXEL_ID);
    if ('metaSignal' in parsed.data && !metaForwarded) delete parsed.data.metaSignal;
    const shopperAgent = metaForwarded ? request.headers.get('user-agent')?.slice(0, 400) : undefined;
    const customerName=env.APP_ENV==='development'?'almina_customer':'__Host-almina_customer';
    const customerCookies=(await cookies()).getAll(customerName);
    const customerToken=customerCookies.length===1&&/^[A-Za-z0-9_-]{43}$/.test(customerCookies[0]!.value)?customerCookies[0]!.value:null;
    const target = new URL(stripeAction ? '/api/v1/payments/stripe/'+stripeAction : locationOnly ? (coverageOnly ? '/api/v1/checkout/coverage' : '/api/v1/checkout/location') : quoteRequest ? '/api/v1/checkout/quote' : '/api/v1/checkout', env.API_ORIGIN);
    const result = await sendCheckout(parsed.data, data => fetch(target, {
      method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: env.WEB_ORIGIN, 'X-CSRF-Protection': '1', ...(customerToken?{Cookie:customerName+'='+customerToken}:{}), ...visitorIdentity(request.headers), ...(shopperAgent ? { [visitorAgentHeader]: shopperAgent } : {}) },
      body: JSON.stringify(data), signal: AbortSignal.timeout(15000),
    }));
    const body: unknown = await result.json();
    if (!result.ok) {
      const error = apiErrorSchema.safeParse(body);
      return failure(result.status, error.success ? error.data.error.code : 'SERVICE_UNAVAILABLE');
    }
    const envelope = z.object({ data: stripeAction ? stripeCheckoutDtoSchema : locationOnly ? (coverageOnly ? deliveryCoverageDtoSchema : reverseLocationDtoSchema) : quoteRequest ? quoteDtoSchema : checkoutDtoSchema, requestId: z.uuid() }).strict().safeParse(body);
    if (!envelope.success) return failure(502, 'SERVICE_UNAVAILABLE');
    const data = envelope.data.data;
    // Placing an order, or reserving and releasing stock for a card payment, changes what browse cards should show. A
    // cache failure never turns a committed order into an error.
    if (quoteOnly === false || stripeAction === 'start' || stripeAction === 'cancel') {
      try { revalidateTag(catalogContentTags.products, { expire: 0 }); } catch { console.error('Storefront stock cache refresh failed'); }
    }
    return Response.json(quoteRequest ? { quote: data, quoteHash: createHash('sha256').update(JSON.stringify(data)).digest('hex') } : data,
      { status: result.status, headers });
  } catch { return failure(502, 'SERVICE_UNAVAILABLE'); }
}

export async function stripeCheckoutMode():Promise<'off'|'test'|'live'>{
  const env=getWebEnvironment();
  if(!env.CHECKOUT_ENABLED)return 'off';
  if(env.STRIPE_TEST_ENABLED)return 'test';
  if(env.APP_ENV!=='production')return 'off';
  try{
    const response=await fetch(new URL('/api/v1/payments/stripe/availability',env.API_ORIGIN),{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(3000),headers:serverIdentity()});
    const parsed=z.object({data:z.object({available:z.boolean(),testMode:z.boolean()})}).safeParse(await response.json());
    return response.ok&&parsed.success&&parsed.data.data.available&&!parsed.data.data.testMode?'live':'off';
  }catch{return 'off';}
}
