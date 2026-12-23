import { test, expect, reset, commerceOrigin, checkoutOrigin, login, streamSettled, adminOrigin, productId, saveProductButton, savedToast, chooseBrand, openMoreDetails } from './fixtures';

test.beforeEach(async ({ request }) => { await reset(request); });

test('staff format product text with buttons and a preview, and it saves as plain text', async ({ page }) => {
  await login(page); await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page); await chooseBrand(page);
  const description = page.getByRole('textbox', { name: 'Description', exact: true });
  // The End key does not move the caret on macOS, so place it directly.
  const caretToEnd = () => description.evaluate((area: HTMLTextAreaElement) => { area.focus(); area.setSelectionRange(area.value.length, area.value.length); });

  await description.fill('Gentle daily care');
  await description.selectText();
  await page.getByRole('button', { name: 'Heading', exact: true }).click();
  await expect(description).toHaveValue('## Gentle daily care');

  await caretToEnd();
  await description.pressSequentially('\n\nUse one pump');
  for (let index = 0; index < 4; index++) await description.press('Shift+ArrowLeft');
  await page.getByRole('button', { name: 'Bold (Ctrl+B)' }).first().click();
  await expect(description).toHaveValue(/Use one \*\*pump\*\*$/);

  await caretToEnd();
  await description.pressSequentially('\n\nSoft on skin\nFragrance free');
  await description.press('Shift+ArrowUp');
  await page.getByRole('button', { name: 'Bulleted list' }).first().click();
  await expect(description).toHaveValue(/- Soft on skin\n- Fragrance free$/);

  // The preview shows what customers will see; the typed text is still what is saved.
  await page.getByRole('button', { name: 'Preview' }).first().click();
  const preview = page.locator('[aria-live="polite"]').filter({ has: page.getByRole('heading', { name: 'Gentle daily care' }) });
  await expect(preview.locator('h3')).toHaveText('Gentle daily care');
  await expect(preview.locator('strong')).toHaveText('pump');
  await expect(preview.locator('li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Write' }).first().click();

  await openMoreDetails(page);
  await page.getByLabel('Usage information', { exact: true }).fill('<script>window.__ran = 1</script>');
  const sent = page.waitForRequest(request => request.method() === 'PUT' && request.url() === `${adminOrigin}/api/admin/products/${productId}`);
  await saveProductButton(page).click();
  expect((await sent).postData() ?? '').toContain('## Gentle daily care');
  await expect(savedToast(page)).toBeVisible();

  const stored = await (await page.request.get(`${adminOrigin}/api/admin/products/${productId}`)).json();
  // Browsers submit line breaks in a form as CRLF; the reader accepts both.
  expect(String(stored.description).replace(/\r\n/g, '\n')).toBe('## Gentle daily care\n\nUse one **pump**\n\n- Soft on skin\n- Fragrance free');

});

test('a product page shows marked-up text as headings, bold and lists, and search engines get plain words', async ({ page, request }) => {
  const description = '## Gentle daily care\n\nUse one **pump**\n\n- Soft on skin\n- Fragrance free\n\n<script>window.__ran = 1</script>';
  const seeded = await request.post(`${commerceOrigin}/__fixture/products`, { data: { products: [{ name: 'Rich Text Lotion', brand: 'Calm', description, warnings: '**Keep away** from eyes.\n\n- Stop if irritated' }] } });
  const [id] = (await seeded.json()).productIds as string[];
  // This storefront reads the same fixture API the seed went to.
  await page.goto(`${checkoutOrigin}/products/rich-text-lotion--${id}`);
  const about = page.locator('#product-description');
  await expect(about.getByRole('heading', { name: 'Gentle daily care', level: 3 })).toBeVisible();
  await expect(about.locator('strong')).toHaveText('pump');
  await expect(about.locator('li')).toHaveText(['Soft on skin', 'Fragrance free']);
  await expect(about).not.toContainText('**');
  await expect(about).not.toContainText('##');
  await expect(about).toContainText('<script>window.__ran = 1</script>');
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  // The one-line warning in the purchase box carries no marks.
  await expect(page.locator('.product-purchase-warnings')).toHaveText(/^Keep away from eyes\.\n\n• Stop if irritated$/);

  const data = await page.locator('script[type="application/ld+json"]').allTextContents();
  const product = data.map(text => JSON.parse(text)).flat().find(item => item?.['@type'] === 'Product');
  expect(product.description).toMatch(/^Gentle daily care\n\nUse one pump\n\n• Soft on skin\n• Fragrance free/);
});
