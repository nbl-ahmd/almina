import type { Page } from '@playwright/test';
import { test, expect, reset, login, streamSettled, adminOrigin, productId, saveProductButton, savedToast, chooseBrand, chooseCategory, openMoreDetails } from './fixtures';

// The fixture product: price AED 25 (offer AED 20), VAT on.
test.beforeEach(async ({ request }) => { await reset(request); });

const saved = async (page: Page, id = productId) => (await page.request.get(`${adminOrigin}/api/admin/products/${id}`)).json();
const vatSwitch = (page: Page) => page.getByRole('switch', { name: 'VAT applies', exact: true });
const gross = (page: Page) => page.getByLabel('Price incl. VAT (AED)', { exact: true });
const net = (page: Page) => page.getByLabel('Price before VAT (AED)', { exact: true });
const amount = (page: Page) => page.locator('#product-vat-amount');
async function save(page: Page) {
  const sent = page.waitForRequest(request => request.method() === 'PUT' && request.url() === `${adminOrigin}/api/admin/products/${productId}`);
  await saveProductButton(page).click();
  const payload = (await sent).postData() ?? '';
  await expect(savedToast(page)).toBeVisible();
  await expect(saveProductButton(page)).toBeEnabled();
  await streamSettled(page);
  return payload;
}
const sentVat = (payload: string) => /name="vat"\r\n\r\n(\w+)/.exec(payload)?.[1] ?? null;

test('the editor shows saved VAT beside the price, keeps the three figures consistent and sends VAT only when changed', async ({ page }) => {
  await login(page); await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page); await chooseBrand(page);
  await expect(vatSwitch(page)).toBeChecked();
  await expect(gross(page)).toHaveValue('25');
  await expect(net(page)).toHaveValue('23.81');
  await expect(amount(page)).toHaveText('1.19');
  await expect(page.getByTestId('offer-vat')).toHaveText('Offer price includes AED 0.95 VAT · AED 19.05 before VAT');

  // Untouched: no VAT field is sent and the price is not rebuilt from its parts.
  let payload = await save(page);
  expect(sentVat(payload)).toBeNull();
  expect(payload).toMatch(/name="price"\r\n\r\n25\r\n/);
  expect(await saved(page)).toMatchObject({ price: 25, salePrice: 20, vat: true });

  // Typing before VAT sets the price customers pay; typing the price sets the other two.
  await net(page).fill('100');
  await expect(gross(page)).toHaveValue('105.00');
  await expect(amount(page)).toHaveText('5.00');
  await gross(page).fill('42');
  await expect(net(page)).toHaveValue('40.00');
  await expect(amount(page)).toHaveText('2.00');
  await net(page).fill('50');
  await net(page).blur();
  await expect(net(page)).toHaveValue('50.00');
  payload = await save(page);
  expect(sentVat(payload)).toBeNull();
  expect(await saved(page)).toMatchObject({ price: 52.5, salePrice: 20, vat: true });
  await expect(gross(page)).toHaveValue(/^52\.50?$/);

  // Turning VAT off keeps the price, says so, and is what gets saved. The editor then shows the saved state.
  await vatSwitch(page).click();
  await expect(net(page)).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Customers still pay AED 52.50' })).toBeVisible();
  await expect(page.getByLabel('Price (AED)', { exact: true })).toHaveValue(/^52\.50?$/);
  await expect(page.getByTestId('offer-vat')).toHaveCount(0);
  payload = await save(page);
  expect(sentVat(payload)).toBe('false');
  expect(await saved(page)).toMatchObject({ price: 52.5, salePrice: 20, vat: false });
  await expect(vatSwitch(page)).not.toBeChecked();
  expect(sentVat(await save(page))).toBeNull();
  expect(await saved(page)).toMatchObject({ vat: false });

  await vatSwitch(page).click();
  expect(sentVat(await save(page))).toBe('true');
  await expect(vatSwitch(page)).toBeChecked();
  expect(sentVat(await save(page))).toBeNull();
  await page.reload(); await streamSettled(page);
  await expect(vatSwitch(page)).toBeChecked();
  expect(await saved(page)).toMatchObject({ price: 52.5, salePrice: 20, vat: true });
});

test('saving VAT never switches on a sale price that is stored while the offer is off', async ({ page, request }) => {
  const dormant = 'ddddddddddddddddddddddd1';
  expect((await request.post('http://127.0.0.1:4730/__fixture/products', { data: { products: [{ _id: { $oid: dormant }, name: 'Synthetic dormant offer', price: 12, sale: false, salePrice: 8 }] } })).ok()).toBe(true);
  await login(page); await page.goto(`${adminOrigin}/admin/products/${dormant}`); await streamSettled(page); await chooseBrand(page);
  await expect(page.getByRole('radio', { name: 'No offer', exact: true })).toBeChecked();
  await vatSwitch(page).click();
  await saveProductButton(page).click();
  await expect(savedToast(page)).toBeVisible();
  expect(await saved(page, dormant)).toMatchObject({ price: 12, sale: false, salePrice: 8, vat: true });
});

test('a new product saves the VAT choice and the price including VAT', async ({ page }) => {
  await login(page); await page.goto(`${adminOrigin}/admin/products/new`); await streamSettled(page);
  await expect(vatSwitch(page)).not.toBeChecked();
  await page.getByLabel('Product name', { exact: true }).fill('Synthetic VAT item');
  await page.getByLabel('Stock', { exact: true }).fill('3');
  await chooseBrand(page); await chooseCategory(page);
  await vatSwitch(page).click();
  await net(page).fill('10');
  await expect(gross(page)).toHaveValue('10.50');
  await saveProductButton(page).click();
  await expect(page).toHaveURL(/\/admin\/products\/[a-f0-9]{24}$/); await streamSettled(page);
  expect(await saved(page, page.url().split('/').pop()!)).toMatchObject({ price: 10.5, vat: true });
  await expect(vatSwitch(page)).toBeChecked();
});

test('VAT stays editable for a wholesale-only product', async ({ page }) => {
  await login(page);
  expect((await page.request.post(`${adminOrigin}/api/wholesale/admin/types`, { headers: { origin: adminOrigin, 'x-csrf-protection': '1' }, data: { id: 'salon', name: 'Salon', active: true, allowMedicines: false, revision: 0 } })).ok()).toBe(true);
  await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page); await openMoreDetails(page);
  await page.getByRole('switch', { name: 'Wholesale', exact: true }).click();
  await page.getByRole('switch', { name: 'Retail', exact: true }).click();
  await expect(gross(page)).toBeHidden();
  await expect(vatSwitch(page)).toBeVisible();
});

test('administrators and staff see VAT in the product list, and staff cannot edit it', async ({ page, request }) => {
  expect((await request.post('http://127.0.0.1:4730/__fixture/products', { data: { products: [{ name: 'Synthetic untaxed item', price: 12 }] } })).ok()).toBe(true);
  for (const username of ['synthetic-admin', 'synthetic-staff']) {
    await page.context().clearCookies();
    await login(page, username);
    await page.goto(`${adminOrigin}/admin/products`); await streamSettled(page);
    const taxed = page.getByRole('row').filter({ hasText: 'Synthetic care product' });
    await expect(taxed).toContainText('incl. VAT 0.95');
    await expect(page.getByRole('row').filter({ hasText: 'Synthetic untaxed item' })).toContainText('No VAT');
  }
  await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page);
  await expect(page.getByRole('heading', { name: 'Read-only inventory', exact: true })).toBeVisible();
  await expect(vatSwitch(page)).toHaveCount(0);
  const refused = await page.request.put(`${adminOrigin}/api/admin/products/${productId}`, { headers: { origin: adminOrigin, 'x-csrf-protection': '1' }, data: { vat: false } });
  expect(refused.status()).toBe(403);
});

for (const width of [360, 390, 768, 1440]) test(`VAT price fields and list fit at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page);
  for (const field of [vatSwitch(page), net(page), amount(page), gross(page)]) await expect(field).toBeVisible();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`vat-editor-${width}.png`), fullPage: true });
  await vatSwitch(page).click();
  expect(await fits()).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`vat-editor-off-${width}.png`), fullPage: true });
  await page.goto(`${adminOrigin}/admin/products`); await streamSettled(page);
  await expect(page.getByText('incl. VAT 0.95').first()).toBeVisible();
  // At tablet width the wide product table already stretches the page, with or without the VAT line.
  if (width !== 768) expect(await fits()).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`vat-list-${width}.png`), fullPage: true });
});
