import { longAdminPath, shortAdminPath } from '../admin/paths';
import { sections } from '../admin/policy';
import { legacyAdminDestination } from '../admin/redirects';

/** `shared`: both addresses serve the admin under /admin. `short`: the admin address drops the prefix. `moved`: the shop
 *  address hands the admin over to it. `closed`: the shop address no longer knows the admin at all. */
export type AdminHostMode = 'shared' | 'short' | 'moved' | 'closed';
type AdminAddresses = { WEB_ORIGIN: string; ADMIN_ORIGIN: string; ADMIN_HOST_MODE?: AdminHostMode };

const separated = (env: AdminAddresses) => env.ADMIN_ORIGIN !== env.WEB_ORIGIN;
const mode = (env: AdminAddresses): AdminHostMode => separated(env) ? env.ADMIN_HOST_MODE ?? 'shared' : 'shared';
const movedAway = (env: AdminAddresses) => mode(env) === 'moved' || mode(env) === 'closed';

/** Whether a browser request may change something in the admin. Until the admin has moved it may come from the shop or the
 *  admin address; afterwards only from the admin address. Only staff routes use this; shop routes accept the shop alone. */
export function fromStaffOrigin(request: Request, env: AdminAddresses) {
  const origin = request.headers.get('origin');
  return origin !== null && (origin === env.ADMIN_ORIGIN || (!movedAway(env) && origin === env.WEB_ORIGIN));
}

/** True on the separate admin host, which must stay out of search results. */
export function isAdminHost(host: string | null, env: AdminAddresses) {
  return separated(env) && host === new URL(env.ADMIN_ORIGIN).host;
}

/** True when admin links in this request should be written without "/admin". */
export const usesShortPaths = (host: string | null, env: AdminAddresses) => mode(env) !== 'shared' && isAdminHost(host, env);

// Setting the parts of a URL, never parsing a joined string: a path such as "//other.example" cannot change the host.
function at(origin: string, path: string, search: URLSearchParams) {
  const target = new URL(origin), [pathname = '/', query = ''] = path.split('?', 2);
  target.pathname = pathname;
  const params = new URLSearchParams(query);
  for (const [key, value] of search) if (!params.has(key) || !query) params.append(key, value);
  target.search = params.toString();
  return target;
}

const reads = (request: Request) => request.method === 'GET' || request.method === 'HEAD';
const adminRoots = new Set<string>([...sections, 'login', 'receipts']);
const adminApi = /^\/api\/(admin|growth\/admin|wholesale\/admin|marketing)(\/|$)/i;
const previewReads = /^\/api\/(category-menu|catalog)(\/|$)/;
const isAdminPath = (path: string) => /^\/admin(\/|$)/i.test(path);
const shopOnlyFiles = /^\/(?:sitemap\.xml|sitemaps|feeds|og|cdn|llms\.txt)(?:\/|$)/i;
const isFile = (path: string) => /\.[a-z0-9]+$/i.test(path);
// The homepage draft preview reads the staff session, which exists only on the admin address.
const isPreview = (url: URL) => url.pathname === '/' && url.searchParams.get('preview') === 'layout';

/** Where to send a page visit that reached the admin address but belongs to the shop ("View storefront", an invitation or
 *  saved shop link), or null to serve it here. Only whole-page visits move: admin pages, requests and files stay. */
export function shopDestination(request: Request, env: AdminAddresses) {
  if (!reads(request) || request.headers.get('sec-fetch-dest') !== 'document') return null;
  if (!isAdminHost(request.headers.get('host'), env)) return null;
  const url = new URL(request.url);
  if (isPreview(url) || /^\/(admin|api|_next)(\/|$)/i.test(url.pathname)) return null;
  const target = new URL(env.WEB_ORIGIN);
  target.pathname = url.pathname; target.search = url.search;
  return target;
}

export type AdminRoute =
  | { kind: 'pass' }
  | { kind: 'notFound' }
  | { kind: 'redirect'; to: URL }
  /** Serve the admin page at `pathname` while the browser keeps the short address. */
  | { kind: 'rewrite'; pathname: string };

const pass: AdminRoute = { kind: 'pass' }, notFound: AdminRoute = { kind: 'notFound' };

/** What the two addresses do with a request, before anything else looks at it. */
export function adminRoute(request: Request, env: AdminAddresses): AdminRoute {
  const stage = mode(env);
  // The shop's search-engine files are not the admin's, at every stage: no sitemap, feed or social image belongs on this address.
  if (isAdminHost(request.headers.get('host'), env) && shopOnlyFiles.test(new URL(request.url).pathname)) return notFound;
  if (stage === 'shared') {
    const shop = shopDestination(request, env);
    return shop && !legacyAdminDestination(new URL(request.url).pathname) ? { kind: 'redirect', to: shop } : pass;
  }
  const url = new URL(request.url), path = url.pathname, legacy = legacyAdminDestination(path);
  if (!isAdminHost(request.headers.get('host'), env)) {
    if (stage === 'short') return pass;
    if (adminApi.test(path)) return notFound;
    if (!legacy && (!isAdminPath(path) || isFile(path))) return pass;
    if (stage === 'closed' || !reads(request)) return notFound;
    return { kind: 'redirect', to: at(env.ADMIN_ORIGIN, shortAdminPath(legacy ?? path), url.searchParams) };
  }
  if (isPreview(url) || path.startsWith('/_next/')) return pass;
  if (path === '/api' || path.startsWith('/api/')) {
    return stage === 'short' || adminApi.test(path) || (reads(request) && previewReads.test(path)) ? pass : notFound;
  }
  if (legacy || (isAdminPath(path) && !isFile(path))) {
    return reads(request) ? { kind: 'redirect', to: at(url.origin, shortAdminPath(legacy ?? path), url.searchParams) } : pass;
  }
  if (path === '/' || adminRoots.has(path.split('/')[1]!)) return { kind: 'rewrite', pathname: longAdminPath(path) };
  if (isFile(path)) return pass;
  const shop = shopDestination(request, env);
  if (shop) return { kind: 'redirect', to: shop };
  return stage === 'short' ? pass : notFound;
}
