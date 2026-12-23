import { expect, test } from '@playwright/test';

/** A paid advert opens a product page in a browser that has never seen the shop. Nothing may stand between the visitor and "Add to cart". */
const address = '/products/synthetic-vitamin-c-booster-shot-30ml--LANDING_1?utm_source=facebook&utm_medium=paid_social&fbclid=synthetic';
const pixel7 = { width: 412, height: 839 };
/** The first-visit cookie question is at most this tall on a phone (checked in analytics.spec.ts), and rests on the 65px tab bar. */
const cookieQuestion = 150;
// A first visit: unlike the other specs, no answer to the delivery question is stored.
test.use({ storageState: { cookies: [], origins: [] } });

for (const locale of ['en', 'ar'] as const) test(`price and Add to cart fit a phone's first screen, above the cookie question (${locale})`, async ({ page, context, baseURL }) => {
  await page.setViewportSize(pixel7);
  if (locale === 'ar') await context.addCookies([{ name: 'almina_lang', value: 'ar', url: baseURL! }]);
  await page.goto(address);
  const price = page.locator('.pdp-price'), add = page.locator('.pdp-purchase .add-to-cart');
  await expect(price).toContainText('57.00');
  const box = (await add.boundingBox())!;
  expect((await price.boundingBox())!.y).toBeLessThan(box.y);
  expect(box.y + box.height).toBeLessThanOrEqual(pixel7.height - 65 - cookieQuestion);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Synthetic Vitamin C Booster Shot 30ml');
  // The name is not repeated under the button, nor its size under the name.
  await expect(page.locator('.product-summary')).toHaveCount(0);
  await expect(page.locator('.product-information').getByText('30ml', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 3, name: 'Product Details' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 4, name: 'When should I apply it?' })).toBeVisible();
});

test('the delivery question never opens by itself on a product page, and still opens from the header', async ({ page }) => {
  await page.setViewportSize(pixel7);
  await page.goto(address);
  await page.waitForTimeout(3000);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Deliver to/ }).click();
  await expect(page.getByRole('dialog', { name: 'Where are we delivering?' })).toBeVisible();
});

test('a visitor who reaches a product before the delivery question is due is not interrupted; a browsing visitor is asked', async ({ page }) => {
  await page.goto('/products');
  await page.getByRole('heading', { name: 'Daily Care', exact: true }).getByRole('link').click();
  await expect(page).toHaveURL(/\/products\/daily-care--/);
  await page.waitForTimeout(2500);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.goto('/products');
  await expect(page.getByRole('dialog', { name: 'Where are we delivering?' })).toBeVisible();
});
