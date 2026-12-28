/** Store accounts are fulfilment identities, never catalogue or marketing operators. Their one product power is the pharmacy
 * list and its on/off switch (pharmacy-products.ts); prices, content, imports and drafts stay out of reach.
 * Kept shared so the browser gateway and persistent API enforce the same boundary.
 * Existing person accounts retain their established access until explicitly retired. */
export function storeAccountRouteAllowed(method: string, path: string): boolean {
  const verb = method === 'HEAD' ? 'GET' : method;
  const route = path.replace(/^\/api\//, '').replace(/\/$/, '');
  if (/^orders\/notifications(?:\/(?:read|preferences|test))?$/.test(route)) return (verb==='GET'&&(route==='orders/notifications'||route.endsWith('/preferences')))||(verb==='POST'&&(route.endsWith('/read')||route.endsWith('/test')))||(verb==='PUT'&&route.endsWith('/preferences'));
  if (verb === 'GET' && /^(auth\/me|orders(?:\/(?:receiving|events|notification-settings)|\/[a-f0-9]{24})?)$/i.test(route)) return true;
  if (verb === 'POST' && /^(auth\/(logout|logout-all)|orders\/subscribe|orders\/events\/ticket|orders\/[a-f0-9]{24}\/(confirm|pack|adjust))$/i.test(route)) return true;
  if ((verb === 'GET' && route === 'products/pharmacy/list') || (verb === 'POST' && route === 'products/pharmacy/availability')) return true;
  if (verb === 'DELETE' && route === 'orders/subscribe') return true;
  // The Android app registers its phone under the store login too (the alarm is for the people at the counter). Listing stays administrators'.
  if (/^devices$/.test(route) && verb === 'POST') return true;
  if (/^devices\/[a-f0-9-]{36}$/.test(route) && (verb === 'PUT' || verb === 'DELETE')) return true;
  return verb === 'PUT' && /^orders\/(?:cancel\/)?[a-f0-9]{24}$/i.test(route);
}
