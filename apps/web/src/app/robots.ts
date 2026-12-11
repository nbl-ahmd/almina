import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { isAdminHost } from '../lib/security/admin-origin';
import { getWebEnvironment } from '../lib/server/env';
import { refusedCrawlerTokens } from '../lib/security/search-bots';
export const dynamic = 'force-dynamic';
export default async function robots(): Promise<MetadataRoute.Robots> {
  const env = getWebEnvironment();
  if (env.APP_ENV !== 'production') return { rules: { userAgent: '*', disallow: '/' } };
  // The admin address carries no sitemap. It stays crawlable on purpose: a crawler that may fetch a page reads its noindex, while one
  // told to keep out can still list a bare address it found a link to. Every page and file there answers noindex.
  if (isAdminHost((await headers()).get('host'), env)) return { rules: [{ userAgent: '*', disallow: '/api/' }, { userAgent: refusedCrawlerTokens, disallow: '/' }] };
  // Crawlers may read other excluded HTML so they can see its noindex directive; robots disallow alone cannot prevent
  // URL-only indexing. Search results are the exception: each one runs a live search, so every crawler is asked to stay away.
  // No `Allow: /` line: a crawler that takes the first matching line would then ignore the exclusions below it.
  return { rules: [{ userAgent: '*', disallow: ['/api/', '/search'] }, { userAgent: refusedCrawlerTokens, allow: ['/feeds/'], disallow: '/' }], sitemap: `${env.WEB_ORIGIN}/sitemap.xml` };
}
