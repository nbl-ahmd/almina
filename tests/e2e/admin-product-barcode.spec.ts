import type { Page } from '@playwright/test';
import { test, expect, reset, login, streamSettled, adminOrigin, saveProductButton, chooseBrand, chooseCategory } from './fixtures';

test.beforeEach(async ({ request }) => { await reset(request); });
const saved = async (page: Page, id: string) => (await page.request.get(`${adminOrigin}/api/admin/products/${id}`)).json();
async function create(page: Page, barcode: string, alsoGtin = true) {
  await page.goto(`${adminOrigin}/admin/products/new`); await streamSettled(page);
  await page.getByLabel('Product name', { exact: true }).fill('Synthetic barcode item');
  await page.getByLabel('Stock', { exact: true }).fill('3');
  await page.getByLabel('Price (AED)', { exact: true }).or(page.getByLabel('Price incl. VAT (AED)', { exact: true })).first().fill('10');
  await chooseBrand(page); await chooseCategory(page);
  await page.getByLabel('Barcode (optional)', { exact: true }).fill(barcode);
  const box = page.getByRole('checkbox', { name: /Also save it as the product's GTIN/ });
  if (barcode === '4006381333931') { await expect(box).toBeChecked(); if (!alsoGtin) await box.uncheck(); } else await expect(box).toHaveCount(0);
  await saveProductButton(page).click();
  await expect(page).toHaveURL(/\/admin\/products\/[a-f0-9]{24}$/); await streamSettled(page);
  return saved(page, page.url().split('/').pop()!);
}

test('a valid manufacturer barcode is also saved as the GTIN, with one input', async ({ page }) => {
  await login(page);
  await page.goto(`${adminOrigin}/admin/products/new`); await streamSettled(page);
  await expect(page.getByLabel('Verified GTIN (optional)')).toHaveCount(0);
  const product = await create(page, '4006381333931');
  expect(product).toMatchObject({ barcode: '4006381333931', gtin: '4006381333931', identifierStatus: 'assigned' });
});

test('the GTIN copy can be switched off, and the shop\'s own codes stay a barcode only', async ({ page }) => {
  await login(page);
  const optedOut = await create(page, '4006381333931', false);
  expect(optedOut.barcode).toBe('4006381333931'); expect(optedOut.gtin ?? '').toBe('');
  const own = await create(page, '2000000000015');
  expect(own.barcode).toBe('2000000000015'); expect(own.gtin ?? '').toBe('');
  const bad = await create(page, '1234567890');
  expect(bad.barcode).toBe('1234567890'); expect(bad.gtin ?? '').toBe('');
});

test('a barcode another product already uses is flagged while typing and refused on save', async ({ page }) => {
  await login(page);
  const first = await create(page, '771234');
  expect(first.barcode).toBe('771234');
  await page.goto(`${adminOrigin}/admin/products/new`); await streamSettled(page);
  await page.getByLabel('Product name', { exact: true }).fill('Synthetic duplicate item');
  await page.getByLabel('Barcode (optional)', { exact: true }).fill('771234');
  await expect(page.getByRole('alert').filter({ hasText: 'Another product already uses this barcode' })).toBeVisible();
  // Saving is held back while the warning shows; the server refuses a repeat too (see the catalog integration test).
  await page.getByLabel('Stock', { exact: true }).fill('3');
  await page.getByLabel('Price (AED)', { exact: true }).or(page.getByLabel('Price incl. VAT (AED)', { exact: true })).first().fill('10');
  await chooseBrand(page); await chooseCategory(page);
  let posted = false; page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/admin/products')) posted = true; });
  await saveProductButton(page).click();
  await page.waitForTimeout(800);
  expect(posted).toBe(false); await expect(page).toHaveURL(/\/admin\/products\/new$/);
  await page.getByLabel('Barcode (optional)', { exact: true }).fill('771235');
  await expect(page.getByRole('alert').filter({ hasText: 'Another product already uses this barcode' })).toHaveCount(0);
  await saveProductButton(page).click();
  await expect(page).toHaveURL(/\/admin\/products\/[a-f0-9]{24}$/);
});
