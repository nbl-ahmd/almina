import { expect, test } from '@playwright/test';

const token = (id: string) => `/receipt/${id}.${'A'.repeat(43)}`;

test('a guest invoice link renders the title in both languages, seller, VAT breakdown and totals, and prints without the site chrome', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const response = await page.goto(token('aaaaaaaaaaaaaaaaaaaaaaaa'));
  expect(response?.headers()['cache-control'] ?? '').not.toContain('public');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tax Invoice');
  await expect(page.locator('h1 [lang="ar"]')).toHaveText('فاتورة ضريبية');
  await expect(page).toHaveTitle(/Tax Invoice/);
  // The Arabic title sits above the English one, and the logo has loaded before anyone prints.
  const [arabic, english] = await Promise.all([page.locator('h1 [lang="ar"]').boundingBox(), page.getByText('Tax Invoice', { exact: true }).boundingBox()]);
  expect(arabic!.y).toBeLessThan(english!.y);
  await expect.poll(() => page.locator('.vat-receipt__logo').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  const receipt = page.locator('.vat-receipt');
  for (const text of ['Synthetic North Pharmacy LLC', 'TRN 100000000000001', 'Invoice no.', 'POS-1001', 'Date of issue', 'Date of supply', 'Unit price (incl. VAT)', '22.50', '5.00', '38.10', '1.90', '5%', 'No VAT charged', 'AED 62.50']) await expect(receipt).toContainText(text);
  await expect(page.getByRole('button', { name: 'Download PDF / Print' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  // "Save as PDF" must give the receipt alone on one page, with no blank pages left by the hidden site chrome.
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(1);
  await expect(page.getByRole('button', { name: 'Download PDF / Print' })).toBeHidden();
  await expect(page.locator('header').first()).toBeHidden();
  expect(errors).toEqual([]);
});

test('a receipt that is not ready yet, a tampered link and a malformed link each say so plainly', async ({ page }) => {
  await page.goto(token('bbbbbbbbbbbbbbbbbbbbbbbb'));
  await expect(page.getByRole('heading', { name: 'Your tax invoice is not ready yet' })).toBeVisible();
  await page.goto(token('cccccccccccccccccccccccc'));
  await expect(page.getByRole('heading', { name: 'Invoice not found' })).toBeVisible();
  const malformed = await page.goto('/receipt/not-a-token');
  expect(malformed?.status()).toBe(404);
});
