import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { isScannerPath, isSearchPage, refusedAsCrawler, refusedOnSearch } from '../apps/web/src/lib/security/search-bots';
import { config, proxy } from '../apps/web/src/proxy';

test('clients that say they are automated are refused on the search page', () => {
  for (const agent of [
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    'Mozilla/5.0 (compatible; MJ12bot/v1.4.8; http://mj12bot.com/)',
    'Mozilla/5.0 (compatible; EDPCompanyIndex/1.0; +https://dubai-companies.edpid.org/bot)',
    'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
    'Mozilla/5.0 (compatible; SERankingBacklinksBot/1.0; +https://seranking.com/backlinks-crawler)',
    'Mozilla/5.0 (Linux; Android 7.0;) AppleWebKit/537.36 (HTML, like Gecko) Mobile Safari/537.36 (compatible; PetalBot;+https://webmaster.petalsearch.com/site/petalbot)',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36 (compatible; meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot',
    'Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', 'AdsBot-Google (+http://www.google.com/adsbot.html)', 'GoogleOther',
    'curl/8.7.1', 'Wget/1.21', 'python-requests/2.32.3', 'Scrapy/2.11 (+https://scrapy.org)', 'Go-http-client/2.0', '', '   ',
    'axios/1.7.7', 'node-fetch/1.0', 'undici', 'okhttp/4.12.0', 'Apache-HttpClient/4.5.14 (Java/17)', 'Java/17.0.2', 'GuzzleHttp/7', 'Mozilla/5.0 (Unknown; Linux x86_64) AppleWebKit/538.1 (KHTML, like Gecko) PhantomJS/2.1.1 Safari/538.1',
  ]) assert.equal(refusedOnSearch(agent), true, agent);
  assert.equal(refusedOnSearch(null), true);
});

test('browsers, in-app browsers and link previews can use search', () => {
  for (const agent of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.35 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
    'Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 12; CUBOT) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 BOTIM/3.40',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]',
    'WhatsApp/2.23.20.0 A', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Twitterbot/1.0', 'TelegramBot (like TwitterBot)', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'LinkedInBot/1.0',
  ]) assert.equal(refusedOnSearch(agent), false, agent);
});

// Known gap: the release and browser checks send these, so they are allowed. A copied browser user agent is allowed too.
test('plain Node requests and headless Chrome are not recognised yet', () => {
  for (const agent of ['node', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/149.0 Safari/537.36'])
    assert.equal(refusedOnSearch(agent), false, agent);
});

test('only the search page is covered', () => {
  for (const path of ['/search', '/search/']) assert.equal(isSearchPage(path), true, path);
  for (const path of ['/', '/products', '/searching', '/search/x', '/api/search/suggest', '/products/search--PD1']) assert.equal(isSearchPage(path), false, path);
});

test('crawlers that bring no shoppers are refused on every page, and search, previews and shoppers are not', () => {
  for (const agent of [
    'Mozilla/5.0 (compatible; meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))', 'Meta-ExternalAgent/1.1',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)', 'CCBot/2.0 (https://commoncrawl.org/faq/)',
    'Mozilla/5.0 (Linux; Android 5.0) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
    'Mozilla/5.0 (Linux; Android 7.0;) Mobile Safari/537.36 (compatible; PetalBot;+https://webmaster.petalsearch.com/site/petalbot)',
    'Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)', 'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    'Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)', 'Mozilla/5.0 (compatible; MJ12bot/v1.4.8; http://mj12bot.com/)',
    'Mozilla/5.0 (compatible; DotBot/1.2; +https://opensiteexplorer.org/dotbot)', 'Mozilla/5.0 (compatible; SERankingBacklinksBot/1.0; +https://seranking.com/backlinks-crawler)',
    'Mozilla/5.0 (compatible; DataForSeoBot/1.0; +https://dataforseo.com/dataforseo-bot)', 'Mozilla/5.0 (compatible; BLEXBot/1.0; +http://webmeup-crawler.com/)',
  ]) assert.equal(refusedAsCrawler(agent), true, agent);
  for (const agent of [null, '', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'WhatsApp/2.23.20.0 A',
    'meta-externalfetcher/1.1', 'meta-webindexer/1.1', 'meta-externalads/1.1',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'GoogleOther', 'AdsBot-Google (+http://www.google.com/adsbot.html)', 'Storebot-Google/1.0',
    'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Applebot/0.1', 'DuckDuckBot/1.1',
    'OAI-SearchBot/1.4', 'ChatGPT-User/1.0', 'Claude-SearchBot/1.0', 'Claude-User/1.0', 'PerplexityBot/1.0', 'Mozilla/5.0 (compatible; AhrefsSiteAudit/6.1; +http://ahrefs.com/robot/site-audit)',
    'Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]',
  ]) assert.equal(refusedAsCrawler(agent), false, String(agent));
});

test('scanner paths are answered without rendering, and shop addresses are not mistaken for them', () => {
  for (const path of ['/wp-login.php', '/wp-admin/', '/blog/wp-includes/wlwmanifest.xml', '/.env', '/.env.production', '/.git/config', '/index.php', '/phpmyadmin', '/a/b.aspx'])
    assert.equal(isScannerPath(path), true, path);
  for (const path of ['/', '/products/php-cream--PD0001', '/products/daily-care--PD0001', '/categories/environment--aaaaaaaaaaaaaaaaaaaaaaaa', '/brands/gitti', '/search', '/admin', '/api/checkout', '/robots.txt', '/sitemap.xml', '/.well-known/security.txt', '/feeds/google.xml'])
    assert.equal(isScannerPath(path), false, path);
});

test('the proxy refuses that crawler on pages but leaves crawl rules, sitemaps and feeds readable', async () => {
  const synthetic = { APP_ENV: 'development', API_ORIGIN: 'http://127.0.0.1:1' };
  const previous = Object.fromEntries(Object.keys(synthetic).map(key => [key, process.env[key]]));
  Object.assign(process.env, synthetic);
  try {
    const visit = async (path: string, agent: string) => proxy(new NextRequest('http://localhost:3000' + path, { headers: { 'user-agent': agent } }));
    for (const path of ['/', '/products/daily-care--PD0001', '/brands/synthetic', '/search?q=a', '/productdetails/PD0001']) {
      const response = await visit(path, 'meta-externalagent/1.1');
      assert.equal(response.status, 403, path);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
    }
    for (const path of ['/robots.txt', '/sitemap.xml', '/sitemaps/products/first.xml', '/feeds/google', '/cdn/products/legacy.webp'])
      assert.notEqual((await visit(path, 'meta-externalagent/1.1')).status, 403, path);
    for (const agent of ['facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Googlebot/2.1)'])
      assert.equal((await visit('/products/daily-care--PD0001', agent)).status, 200, agent);
  } finally {
    for (const [key, value] of Object.entries(previous)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('the proxy runs for pages and data, and not for product images or fixed public files', () => {
  const runs = (url: string) => unstable_doesMiddlewareMatch({ config, url });
  const publicRoot = new URL('../apps/web/public/', import.meta.url);
  // Demo images exist only in the local demo. Every other public file must stay off the proxy, including ones added later.
  const files = readdirSync(publicRoot, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
    .map(entry => '/' + relative(fileURLToPath(publicRoot), join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter(path => !path.startsWith('/demo-catalog/'));
  assert.ok(files.includes('/currency/dirham.svg'));
  for (const path of files) assert.equal(runs(path), false, path);
  for (const origin of ['https://alminapharmacy.com', 'https://cdn.alminapharmacy.com'])
    assert.equal(runs(origin + '/media/w640/v1/almina/products/photo.webp'), false, origin);
  for (const path of ['/', '/products/daily-care--PD0001', '/search', '/cart', '/checkout', '/admin', '/admin/login', '/api/checkout', '/api/growth/campaigns',
    '/robots.txt', '/sitemap.xml', '/mediakit', '/admin/media', '/currency/other', '/map', '/cdn/products/legacy.webp'])
    assert.equal(runs('https://alminapharmacy.com' + path), true, path);
  // The media host serves only images: everything else on it must still reach the proxy to be refused.
  for (const path of ['/', '/admin', '/account', '/robots.txt', '/api/checkout']) assert.equal(runs('https://cdn.alminapharmacy.com' + path), true, path);
});
