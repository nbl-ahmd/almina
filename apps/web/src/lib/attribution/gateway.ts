/** The checkout gateway's rules for order attribution. Pure, so they are testable without Next.js. */

/** Forwarded only while the feature is on, with the shopper's permission, and without a browser privacy signal. */
export function orderSourcePermitted(headers: Headers, enabled: boolean) {
  return enabled && headers.get('x-order-source-consent') === '1' && headers.get('sec-gpc') !== '1' && headers.get('dnt') !== '1';
}

/** An API that predates the field refuses the whole request, before writing anything. The same order is then sent without it,
 *  so a deployment or rollback in the wrong order never costs a sale. The idempotency key is unchanged. */
export async function sendCheckout(data: object, send: (data: object) => Promise<Response>): Promise<Response> {
  const response = await send(data);
  if (response.status !== 400 || !('marketingAttribution' in data)) return response;
  await response.body?.cancel();
  const { marketingAttribution: _dropped, ...order } = data; void _dropped;
  return send(order);
}
