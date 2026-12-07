import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const pathOf = (href: string | null) => href ? new URL(href).pathname : null;
async function alternates(page: Page) {
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('link[rel="alternate"][hreflang]')]
    .map(link => [link.getAttribute('hreflang'), new URL(link.getAttribute('href') ?? '', location.href).pathname])));
}

test('Arabic local pages render in Arabic without a language cookie, with their own canonical and hreflang both ways', async ({ page }) => {
  // A search engine sends no cookie: the /ar/ address alone makes the page and its shell Arabic.
  await page.goto('/ar/ras-al-khaimah');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('.storefront-shell')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('صيدليتك المحلية على الإنترنت في رأس الخيمة');
  await expect(page).toHaveTitle(/\| صيدلية الميناء$/);
  expect(pathOf(await page.locator('link[rel="canonical"]').getAttribute('href'))).toBe('/ar/ras-al-khaimah');
  expect(await alternates(page)).toEqual({ 'en-AE': '/ras-al-khaimah', 'ar-AE': '/ar/ras-al-khaimah', 'x-default': '/ras-al-khaimah' });
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'ar_AE');
  // Links stay among the Arabic pages; the footer's branch link follows the language too.
  await expect(page.getByRole('link', { name: 'جزيرة المرجان' })).toHaveAttribute('href', '/ar/ras-al-khaimah/al-marjan-island');
  await expect(page.locator('footer a[href="/ar/ras-al-khaimah"]')).toHaveCount(1);

  await page.goto('/ras-al-khaimah/al-marjan-island');
  await expect(page.locator('.storefront-shell')).toHaveAttribute('dir', 'ltr');
  expect(await alternates(page)).toEqual({ 'en-AE': '/ras-al-khaimah/al-marjan-island', 'ar-AE': '/ar/ras-al-khaimah/al-marjan-island', 'x-default': '/ras-al-khaimah/al-marjan-island' });
  expect(pathOf(await page.locator('link[rel="canonical"]').getAttribute('href'))).toBe('/ras-al-khaimah/al-marjan-island');
});

test('An English language cookie does not change an Arabic address, and the switcher moves between the twins', async ({ page, context }) => {
  await context.addCookies([{ name: 'almina_lang', value: 'en', url: 'http://127.0.0.1:4710' }]);
  await page.goto('/ar/ras-al-khaimah/al-hudeeba');
  await expect(page.locator('.storefront-shell')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Prime Care Pharmacy، الحديبة');
  // The phone number keeps its digit order inside right-to-left text.
  await expect(page.locator('main a[href="tel:+97172218835"] bdi').first()).toHaveText('07 221 8835');
  const ldTypes = await page.locator('script[type="application/ld+json"]').evaluateAll(nodes => nodes.map(node => JSON.parse(node.textContent ?? '{}')['@type']));
  // The Arabic page points at the branch the English page describes instead of declaring a second pharmacy.
  expect(ldTypes.filter(type => type === 'Pharmacy')).toEqual([]);
  expect(ldTypes).toContain('WebPage');

  await page.getByRole('button', { name: 'English', exact: true }).first().click();
  await expect(page).toHaveURL(/\/ras-al-khaimah\/al-hudeeba$/);
  await expect(page.locator('.storefront-shell')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Prime Care Pharmacy, Al Hudeeba');

  await page.getByRole('button', { name: 'العربية', exact: true }).first().click();
  await expect(page).toHaveURL(/\/ar\/ras-al-khaimah\/al-hudeeba$/);
  await expect(page.locator('.storefront-shell')).toHaveAttribute('dir', 'rtl');
  expect((await context.cookies()).find(cookie => cookie.name === 'almina_lang')?.value).toBe('ar');
});

test('Only the listed Arabic local pages exist', async ({ request }) => {
  expect((await request.get('/ar/ras-al-khaimah/not-a-page')).status()).toBe(404);
  for (const path of ['/ar/ras-al-khaimah/hotels-and-resorts', '/ar/ras-al-khaimah/sheikh-saqr-city', '/ar/ras-al-khaimah/al-riffah']) expect((await request.get(path)).status(), path).toBe(200);
});

for (const width of [390, 1280]) test(`Arabic branch page fits at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/ar/ras-al-khaimah/jazeera-al-hamra');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('صيدلية الميناء، الجزيرة الحمراء');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `.verification-results/arabic-local-${width}.png`, fullPage: true });
});
