// On the separate admin address the console drops its "/admin" prefix: /admin/orders is /orders there. Pure and browser-safe.

/** An admin page address as the admin host shows it. Files under /admin/ (worker, manifest) and APIs keep their paths. */
export function shortAdminPath(href: string) {
  if (!/^\/admin(?=$|[/?#])/.test(href) || /^\/admin\/[^/?#]*\.[a-z]+($|[?#])/i.test(href)) return href;
  // Collapsing leading slashes keeps "/admin//other.example" from becoming an address on another site.
  const rest = href.slice('/admin'.length).replace(/^\/+/, '/');
  return rest.startsWith('/') ? rest : '/' + rest;
}

/** The page behind a short admin-host path. */
export function longAdminPath(pathname: string) {
  if (/^\/admin(\/|$)/.test(pathname)) return pathname;
  return pathname === '/' ? '/admin' : '/admin' + pathname;
}
