import { isDataRequest } from './request-work';
// Each search page render runs a live search, so automated clients are refused before it. This recognises clients that say what
// they are; one that copies a browser's user agent cannot be told apart here. See docs/migration/BANDWIDTH_OPTIMIZATION_2026-11-26.md.
// `bot` must end a word, so BOTIM does not match; CUBOT is a phone maker.
const automated = /(?<!cu)bot(?![a-z])|crawl|spider|slurp|externalagent|externalfetcher|EDPCompanyIndex|GoogleOther|python-requests|python-urllib|aiohttp|httpx|scrapy|go-http-client|libwww-perl|axios|node-fetch|undici|okhttp|apache-httpclient|guzzle|phantomjs|^java\/|^curl\/|^wget\//i;
// These read one page because a person shared its link, to show a preview.
const linkPreview = /facebookexternalhit|WhatsApp|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|SkypeUriPreview/i;
// Crawlers refused on every page: they bring no UAE shoppers, and each page they read is a full server render. These are
// AI training crawlers, SEO tool crawlers, and the Petal and Amazon crawlers. Google, Bing, Apple and DuckDuckGo search,
// AI search and user-requested fetches (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot,
// meta-externalfetcher, meta-webindexer) and link previews (facebookexternalhit, WhatsApp) are not listed.
// Names are the crawlers' own robots.txt tokens; robots.txt asks the same. See docs/migration/VERCEL_EFFICIENCY_2026-11-29.md.
export const refusedCrawlerTokens = ['meta-externalagent', 'GPTBot', 'ClaudeBot', 'CCBot', 'Bytespider', 'PetalBot', 'Amazonbot',
  'AhrefsBot', 'SemrushBot', 'MJ12bot', 'DotBot', 'SERankingBacklinksBot', 'DataForSeoBot', 'BLEXBot'];
const refusedCrawler = new RegExp(`(?:${refusedCrawlerTokens.join('|')})(?![a-z])`, 'i');
export const refusedAsCrawler = (userAgent: string | null) => refusedCrawler.test(userAgent ?? '');
/** Pages only. robots.txt and sitemaps stay readable, and product feeds are fetched by the platforms themselves. */
export const isCrawlerRefusalPath = (path: string) => !isDataRequest(path) && !path.startsWith('/feeds/') && !path.startsWith('/cdn/');
// Paths only vulnerability scanners ask for. Answering them from the proxy avoids rendering a whole not-found page.
const scannerPath = /(?:^|\/)(?:wp-admin|wp-includes|wp-content|wp-json|phpmyadmin|\.git|\.env[^/]*|\.aws|cgi-bin)(?:\/|$)|\.(?:php[0-9]?|asp|aspx|jsp|cgi)$/i;
export const isScannerPath = (path: string) => scannerPath.test(path);
export const isSearchPage = (path: string) => /^\/search\/?$/.test(path);
export function refusedOnSearch(userAgent: string | null): boolean {
  const agent = userAgent?.trim() ?? '';
  return !agent || (automated.test(agent) && !linkPreview.test(agent));
}
