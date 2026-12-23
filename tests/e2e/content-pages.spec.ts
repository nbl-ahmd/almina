import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from './fixtures';

const axe = readFileSync(createRequire(resolve('package.json')).resolve('axe-core/axe.min.js'), 'utf8');
const pages: [string, string][] = [['/contact', 'تحدث مع صيدليتك'], ['/about', 'عناية أكثر بيومك.'], ['/privacy', 'سياسة الخصوصية'], ['/terms', 'شروط الخدمة'],
  ['/returns', 'الإرجاع والاسترداد'], ['/shipping', 'التوصيل والشحن'], ['/saved', 'محفوظات لزيارتك القادمة'], ['/health-guides', 'إرشادات بسيطة لعنايتك اليومية']];

for (const width of [360, 1280]) test(`Arabic information and policy pages are fully in Arabic at ${width}px`, async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'almina_lang', value: 'ar', url: baseURL! }]);
  await page.setViewportSize({ width, height: 900 });
  for (const [path, title] of pages) {
    await page.goto(path);
    const main = page.locator('main');
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(title);
    // Provider names and contact details stay in Latin letters; an English sentence (five words in a row) means a missed translation.
    expect((await main.innerText()).match(/(?:\b[A-Za-z’']+\b[ ,]+){4}[A-Za-z’']+/g), path).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
    await page.evaluate(axe);
    expect(await page.evaluate(async () => (await (window as unknown as { axe: { run: (node: Element) => Promise<{ violations: { id: string }[] }> } }).axe.run(document.querySelector('main')!)).violations.map(item => item.id)), path).toEqual([]);
  }
});

test('the policy contents list jumps to its section, and is always open on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/privacy');
  await page.getByRole('navigation', { name: 'Policy contents' }).getByRole('link', { name: 'Children', exact: true }).click();
  await expect(page).toHaveURL(/\/privacy#children$/);
  await expect(page.getByRole('heading', { name: 'Children', exact: true })).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/returns');
  const link = page.getByRole('link', { name: 'Questions', exact: true });
  await expect(link).toBeHidden();
  await page.getByText('On this page', { exact: true }).click();
  await link.click();
  await expect(page.getByRole('heading', { name: 'Questions', exact: true })).toBeInViewport();
});

test('an empty saved list asks the server for nothing and shows no error', async ({ page }) => {
  let calls = 0;
  page.on('request', request => { if (request.url().endsWith('/api/saved-products')) calls += 1; });
  await page.goto('/saved');
  await expect(page.getByRole('heading', { name: 'Keep your favourites close.' })).toBeVisible();
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
  expect(calls).toBe(0);
});

test('removing the last saved product leaves the empty state, not an old card or error', async ({ page }) => {
  const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  await page.route('**/api/saved-products', route => route.fulfill({ json: { items: [{ id, name: 'Saved test product', href: '/products', price: 10, stock: 5, image: '' }] } }));
  await page.addInitScript(value => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('almina.saved-products.v1', JSON.stringify([value])); sessionStorage.setItem('seeded', '1'); } }, id);
  await page.goto('/saved');
  await expect(page.getByRole('heading', { name: 'Saved test product' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove from saved' }).click();
  await expect(page.getByRole('heading', { name: 'Keep your favourites close.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Saved test product' })).toHaveCount(0);
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
});
