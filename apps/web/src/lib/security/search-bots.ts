import { isDataRequest } from './request-work';
// Each search page render runs a live search, so automated clients are refused before it. This recognises clients that say what
// they are; one that copies a browser's user agent cannot be told apart here. See docs/migration/BANDWIDTH_OPTIMIZATION_2026-11-26.md.
// `bot` must end a word, so BOTIM does not match; CUBOT is a phone maker.
const automated = /(?<!cu)bot(?![a-z])|crawl|spider|slurp|externalagent|externalfetcher|EDPCompanyIndex|GoogleOther|python-requests|python-urllib|aiohttp|httpx|scrapy|go-http-client|libwww-perl|axios|node-fetch|undici|okhttp|apache-httpclient|guzzle|phantomjs|^java\/|^curl\/|^wget\//i;
// These read one page because a person shared its link, to show a preview.
const linkPreview = /facebookexternalhit|WhatsApp|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|SkypeUriPreview/i;
// Crawlers refused on every page: they bring no shoppers, and each page they read is a full server render. Only
// meta-externalagent (Meta's AI training and indexing crawler) is listed. Link previews (facebookexternalhit, WhatsApp),
// user-requested fetches (meta-externalfetcher) and search crawlers are not affected. robots.txt asks the same.
// See docs/migration/VERCEL_EFFICIENCY_2026-11-29.md.
export const refusedCrawlerTokens = ['meta-externalagent'];
const refusedCrawler = new RegExp(refusedCrawlerTokens.join('|'), 'i');
export const refusedAsCrawler = (userAgent: string | null) => refusedCrawler.test(userAgent ?? '');
/** Pages only. robots.txt and sitemaps stay readable, and product feeds are fetched by the platforms themselves. */
export const isCrawlerRefusalPath = (path: string) => !isDataRequest(path) && !path.startsWith('/feeds/') && !path.startsWith('/cdn/');
export const isSearchPage = (path: string) => /^\/search\/?$/.test(path);
export function refusedOnSearch(userAgent: string | null): boolean {
  const agent = userAgent?.trim() ?? '';
  return !agent || (automated.test(agent) && !linkPreview.test(agent));
}
