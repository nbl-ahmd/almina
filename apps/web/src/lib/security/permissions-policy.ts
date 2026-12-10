/**
 * Permissions-Policy for every page this app serves.
 *
 * The delivery-location chip sits in the header of every storefront page, so location must be allowed everywhere the
 * storefront renders. An allowlist of storefront paths broke silently whenever a page was added (brands, area pages,
 * Arabic pages): the browser then refused location without asking and customers were told they had "blocked" it.
 * So the rule is inverted: allowed for this origin by default, closed only for the admin console.
 */
const closed = 'camera=(), microphone=(), geolocation=(), payment=()';
const storefront = 'camera=(), microphone=(), geolocation=(self), payment=()';
export const adminPermissionsPolicy = closed;
/** Order matters: Next applies every matching rule, and a later rule with the same key wins. */
export const permissionsPolicyRules = [
  { source: '/:path*', value: storefront },
  { source: '/admin', value: closed },
  { source: '/admin/:path*', value: closed },
] as const;
/** The value a path ends up with, mirroring the rule order above (used by tests). */
export function permissionsPolicyFor(path: string) {
  return path === '/admin' || path.startsWith('/admin/') ? closed : storefront;
}
