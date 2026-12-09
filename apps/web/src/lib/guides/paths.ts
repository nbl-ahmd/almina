import { guideSlugs } from './slugs';

/** The care and buying guides are static pages built from guides-site/. Each lives at /guides/<slug>, under the hub at /guides.
 *  Next's rewrites send these addresses to internal route handlers under /guide-pages, which proxy.ts never lets a visitor reach directly. */
export const guideHubPath = '/guides';
export const guidePaths: readonly string[] = guideSlugs.map(slug => `${guideHubPath}/${slug}`);
export const guideInternalPrefix = '/guide-pages';
export const isGuidePath = (pathname: string) => pathname === guideHubPath || pathname === '/llms.txt' || guidePaths.includes(pathname);
export const isGuideInternalPath = (pathname: string) => pathname === guideInternalPrefix || pathname.startsWith(`${guideInternalPrefix}/`);
/** next.config `beforeFiles` rewrites: public address to the internal handler. */
export const guideRewrites = () => [
  { source: guideHubPath, destination: `${guideInternalPrefix}/hub` },
  { source: '/llms.txt', destination: `${guideInternalPrefix}/llms` },
  ...guideSlugs.map(slug => ({ source: `${guideHubPath}/${slug}`, destination: `${guideInternalPrefix}/${slug}` })),
];
