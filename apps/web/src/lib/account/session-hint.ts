export const customerSessionEvent='almina-customer-session-change';
// The storefront shell renders data-customer-session="0" when no customer session cookie came with the page.
// Guest pages then answer session-only reads locally instead of sending a request that can only return 401.
export function renderedAsGuest() {
  const rendered = document.querySelector('[data-customer-session]')?.getAttribute('data-customer-session');
  // Shared (cacheable) pages cannot render the hint; there the readable almina_cs cookie answers instead. A signed-in visitor whose
  // session predates that cookie is treated as a guest until a cart, checkout or account page reads the session and sets it.
  if (rendered === undefined || rendered === null) return !/(?:^|; )almina_cs=1(?:;|$)/.test(document.cookie);
  return rendered === '0';
}
/** Keep the rendered hint true after an in-page sign-in or sign-out: layouts do not re-render on client navigation. */
export function setSessionHint(signedIn: boolean) {
  document.querySelector('[data-customer-session]')?.setAttribute('data-customer-session', signedIn ? '1' : '0');
  window.dispatchEvent(new Event(customerSessionEvent));
}
/** GET a session-only customer read, or a local 401 for a page rendered without a session. */
export function customerRead(path: '/api/customer/me' | '/api/customer/addresses') {
  return renderedAsGuest() ? Promise.resolve(new Response(null, { status: 401 })) : fetch(path, { cache: 'no-store' });
}
