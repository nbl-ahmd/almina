type AdminAddresses = { WEB_ORIGIN: string; ADMIN_ORIGIN: string };

/** Whether a browser request may change something in the admin: it must come from the shop address (where the admin still
 *  lives) or the admin address. Only staff routes use this; shop routes keep accepting the shop address alone. */
export function fromStaffOrigin(request: Request, env: AdminAddresses) {
  const origin = request.headers.get('origin');
  return origin !== null && (origin === env.WEB_ORIGIN || origin === env.ADMIN_ORIGIN);
}

/** True on the separate admin host, which must stay out of search results. */
export function isAdminHost(host: string | null, env: AdminAddresses) {
  return env.ADMIN_ORIGIN !== env.WEB_ORIGIN && host === new URL(env.ADMIN_ORIGIN).host;
}

/** Where to send a page visit that reached the admin address but belongs to the shop ("View storefront", an invitation or
 *  saved shop link), or null to serve it here. Only whole-page visits move: admin pages, requests and files stay. */
export function shopDestination(request: Request, env: AdminAddresses) {
  if (!['GET', 'HEAD'].includes(request.method) || request.headers.get('sec-fetch-dest') !== 'document') return null;
  if (!isAdminHost(request.headers.get('host'), env)) return null;
  const { pathname, search } = new URL(request.url);
  return /^\/(admin|api|_next)(\/|$)/i.test(pathname) ? null : new URL(pathname + search, env.WEB_ORIGIN);
}
