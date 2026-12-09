import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guidesData } from '../apps/web/src/lib/guides/generated';
import { guidePolicy } from '../apps/web/src/lib/guides/csp';
import { guideHubPath, guidePaths, guideRewrites, isGuideInternalPath, isGuidePath } from '../apps/web/src/lib/guides/paths';
import { isPublicPath } from '../apps/web/src/lib/seo';

const pages = Object.entries(guidesData.pages);
const jsonLd = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]!));

test('every guide has one public address, indexable, with a rewrite to its handler', () => {
  assert.equal(pages.length, guidePaths.length);
  for (const path of [...guidePaths, guideHubPath]) { assert.ok(isGuidePath(path), path); assert.ok(isPublicPath(path), path); assert.ok(guideRewrites().some(rule => rule.source === path), path); }
  assert.ok(isGuidePath('/llms.txt'));
  assert.ok(!isGuidePath('/products') && !isGuidePath('/guides/extra') && !isGuidePath('/guides/face-serums/') && !isGuidePath('/face-serums'));
});

test('the internal handler path is never public', () => {
  assert.ok(isGuideInternalPath('/guide-pages/face-serums') && isGuideInternalPath('/guide-pages'));
  assert.ok(!isGuideInternalPath('/guide-pagesx') && !isPublicPath('/guide-pages/face-serums'));
});

test('a guide is canonical at its own address and carries its structured data', () => {
  for (const [slug, page] of pages) {
    assert.match(page.html, new RegExp(`<link rel="canonical" href="https://alminapharmacy.com/guides/${slug}">`), slug);
    const types = jsonLd(page.html).map(item => item['@type']);
    for (const type of ['BlogPosting', 'BreadcrumbList', 'FAQPage']) assert.ok(types.includes(type), `${slug} ${type}`);
  }
});

test('a guide points its images, font and icons at /guides-static, never the storefront root', () => {
  for (const html of [guidesData.hub, ...pages.map(([, page]) => page.html)]) {
    assert.doesNotMatch(html, /(?:src|href)="\/(?:img|assets)\//);
    assert.doesNotMatch(html, /url\(\/assets\//);
    assert.match(html, /\/guides-static\/assets\/fonts\/Manrope\.woff2/);
  }
});

test('the policy allows the page\'s own inline blocks by hash and nothing else', () => {
  for (const html of [guidesData.hub, ...pages.map(([, page]) => page.html)]) {
    const policy = guidePolicy(html, true);
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /style-src 'sha256-[A-Za-z0-9+/=]+'/);
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|\*/);
    assert.match(policy, /upgrade-insecure-requests/);
    assert.doesNotMatch(guidePolicy(html, false), /upgrade-insecure-requests/);
  }
});
