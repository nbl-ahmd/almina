import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import { readWebEnvironment } from '@almina/config/env';
import { publicCacheEnabled, publicCacheRewrites } from './src/lib/public-cache';
import { guideRewrites } from './src/lib/guides/paths';
import { localeCookie } from './src/lib/i18n';
import { adminPermissionsPolicy, permissionsPolicyRules } from './src/lib/security/permissions-policy';

// Validate at dev/build/start, but never inject the resulting env into next.config.env.
const environment = readWebEnvironment(process.env);
const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const catalogApiOrigin = process.env.LEGACY_API_ORIGIN ?? process.env.API_ORIGIN ?? 'https://almina-of4b.onrender.com';
const catalogApiUrl = new URL(catalogApiOrigin);

const verificationTag = process.env.AL_MINA_VERIFICATION_TAG;
if (verificationTag && !/^[a-z0-9-]{1,40}$/.test(verificationTag)) throw new Error('Invalid verification build tag');

// Fixed public files without a content hash. Browsers reuse them for a day instead of asking again on every visit; a
// replaced file can take that long to appear. Service workers and downloadable templates are deliberately not listed.
const publicAssetSources = [
  '/:file(logo\\.png|favicon\\.ico|favicon-16x16\\.png|favicon-32x32\\.png|apple-touch-icon\\.png|android-chrome-192x192\\.png|android-chrome-512x512\\.png|maskable-192x192\\.png|maskable-512x512\\.png|manifest\\.json|product-placeholder\\.svg)',
  '/currency/dirham.svg', '/admin/manifest.webmanifest', '/admin/manifest-host.webmanifest', '/design/:path*',
];
// By name, not by ADMIN_ORIGIN: these rules are fixed at build time and the admin host is admin.<domain>.
const adminHostRule = [{ type: 'host' as const, value: 'admin\\..+' }];
const publicAssetCache = 'public, max-age=86400, stale-while-revalidate=604800';

const config: NextConfig = {
  // Isolate visual verification/build output from a running developer session.
  distDir: process.env.ALMINA_LOCAL_DEMO === '1' ? '.next-demo' : process.env.AL_MINA_ISOLATED_DEV === '1' ? '.next-admin-dev' : process.env.AL_MINA_ISOLATED_BUILD === '1' ? (verificationTag ? `.next-verification-${verificationTag}` : '.next-verification') : '.next',
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  // Cached pages may be served stale by a CDN for at most this long in total (their own revalidate period is part of it); without it the
  // default is about a year, which would let a quiet product listing show old stock. Only set while the page cache is on.
  ...(publicCacheEnabled(process.env) ? { expireTime: 360 } : {}),
  reactStrictMode: true,
  // Keep the fixture preview's phone navigation clear of the development badge.
  ...(process.env.ALMINA_REFERENCE_PREVIEW === '1' ? { devIndicators: false as const } : {}),
  // Resolve metadata/404/redirect decisions before committing HTTP headers for every UA.
  htmlLimitedBots: /.*/,
  images: {
    // Fewer responsive sizes: smaller pages and fewer distinct pictures to fetch and cache. /media/ still serves the
    // older widths already shared outside the site.
    deviceSizes: [640, 828, 1200, 1920],
    imageSizes: [96, 160, 256, 384],
    remotePatterns: [
      ...(environment.CLOUDINARY_CLOUD_NAME ? [{ protocol: 'https' as const, hostname: 'res.cloudinary.com', pathname: `/${environment.CLOUDINARY_CLOUD_NAME}/image/upload/**`, search: '' }] : []),
      { protocol: 'https', hostname: 'cdn.alminapharmacy.com', pathname: '/media/**', search: '' },
      { protocol: 'https', hostname: 'cdn.alminapharmacy.com', pathname: '/cdn/**' },
      // Transitional read-only fallback for existing Drive-backed image routes.
      {
        protocol: catalogApiUrl.protocol === 'http:' ? 'http' : 'https',
        hostname: catalogApiUrl.hostname,
        ...(catalogApiUrl.port ? { port: catalogApiUrl.port } : {}),
        pathname: '/api/**',
      },
    ],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 3600,
    dangerouslyAllowSVG: false,
  },
  // Cacheable public pages (off unless PUBLIC_PAGE_CACHE=1 at build). Rewrites run after the proxy, which has already set the policy.
  // The admin host never serves the shop's own service worker.
  async rewrites() { return { beforeFiles: [{ source: '/service-worker.js', has: [...adminHostRule], destination: '/_not-served' }, ...publicCacheRewrites(process.env), ...guideRewrites()], afterFiles: [], fallback: [] }; },
  // One guides section: the English /health-guides address, which held no published guide, goes to /guides. Arabic readers (who choose their
  // language with a cookie) keep the Arabic page, since the guides are English only.
  async redirects() { return [{ source: '/health-guides', missing: [{ type: 'cookie' as const, key: localeCookie, value: 'ar' }], destination: '/guides', permanent: true }]; },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Frame-Options', value: 'DENY' },
      ...(process.env.APP_ENV === 'production' || process.env.APP_ENV === 'staging' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      // Origin only, also between our own pages: Meta's and Google's tags read the previous page's address, which can name a medicine.
      { key: 'Referrer-Policy', value: 'strict-origin' },
    ] }, ...permissionsPolicyRules.map(rule => ({ source: rule.source, headers: [{ key: 'Permissions-Policy', value: rule.value }] })),
    // Header rules see the address before the proxy's rewrite, so the admin host is matched by name. Its worker may cover the host.
    { source: '/:path*', has: [...adminHostRule], headers: [{ key: 'Permissions-Policy', value: adminPermissionsPolicy }] },
    { source: '/admin/worker.js', has: [...adminHostRule], headers: [{ key: 'Service-Worker-Allowed', value: '/' }] }, ...publicAssetSources.map(source => ({ source, headers: [{ key: 'Cache-Control', value: publicAssetCache }] }))];
  },
};

export default config;
