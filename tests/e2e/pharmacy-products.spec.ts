import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { test, expect, reset, login, streamSettled, adminOrigin, commerceOrigin, productId, customer } from './fixtures';

const headers = { origin: adminOrigin, 'x-csrf-protection': '1' };
test.beforeEach(async ({ request }) => { await reset(request); });

test('a pharmacy finds a product, turns it off for every customer and turns it back on', async ({ page, request }) => {
  test.setTimeout(120000);
  await login(page);
  const created = await page.request.post(adminOrigin + '/api/admin/auth/branches', { headers, data: { revision: 0, branch: { id: randomUUID(), name: 'Synthetic Pharmacy', enabled: false, areaIds: [] }, login: { username: 'synthetic-pharmacy', password: 'synthetic-test-password' } } });
  expect(created.ok(), await created.text()).toBeTruthy();
  expect((await page.request.post(adminOrigin + '/api/admin/auth/logout', { headers })).ok()).toBeTruthy();
  await login(page, 'synthetic-pharmacy', 'orders');

  // Reached from the phone's own tab bar, with a full-size target.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(adminOrigin + '/admin/orders?status=pending'); await streamSettled(page);
  await page.getByRole('link', { name: 'Products', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Products', exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: 'Products and stock' });
  await expect(table).toContainText('Synthetic care product'); await expect(table).toContainText('4');
  for (const text of ['AED', 'Price', 'Add product', 'VAT']) await expect(page.locator('#admin-main')).not.toContainText(text);

  await page.getByRole('searchbox', { name: 'Search products' }).fill('nothing like this'); await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No products match', { exact: true }).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search products' }).fill('PD0001'); await page.getByRole('button', { name: 'Search', exact: true }).click();

  // Cancel changes nothing.
  const off = page.getByRole('switch', { name: 'Turn off Synthetic care product' });
  await off.click(); await expect(page.getByRole('alertdialog')).toContainText('every customer, at every pharmacy');
  await page.screenshot({ path: '.verification-results/pharmacy-products-confirm-390.png' });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click(); await expect(off).toBeChecked();
  await off.click(); await page.getByRole('button', { name: 'Turn off', exact: true }).click();
  await expect(page.getByText('Synthetic care product is turned off')).toBeVisible();
  await expect(table).toContainText('by Synthetic Pharmacy');
  const order = () => request.post(commerceOrigin + '/api/orders', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' }, data: { idempotencyKey: randomUUID(), items: [{ productId, quantity: 1 }], customer } });
  expect((await order()).status()).toBe(409);
  expect((await request.get(`${commerceOrigin}/api/products/${productId}`)).status()).toBe(404);

  await page.getByRole('link', { name: /^Turned off/ }).click(); await expect(page).toHaveURL(/view=off/);
  await page.reload(); await streamSettled(page);
  for (const width of [320, 360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 }); await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `no sideways scroll at ${width}`).toBeTruthy();
    if (width === 360 || width === 390) expect((await page.locator('label', { has: page.getByRole('switch') }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `.verification-results/pharmacy-products-${width}.png`, fullPage: true });
  }
  await page.getByRole('switch', { name: 'Turn on Synthetic care product' }).click();
  await expect(page.getByText('Synthetic care product is turned on')).toBeVisible();
  const placed = await order(); expect(placed.ok(), await placed.text()).toBeTruthy();

  // Quick search offers only what this login may open, and its product search lands on this list.
  await page.getByRole('button', { name: 'Quick search' }).click();
  await expect(page.getByText('Add a product', { exact: true })).toHaveCount(0);
  await page.keyboard.type('care'); await page.getByText('Search products for “care”').click();
  await expect(page).toHaveURL(/\/admin\/products\?q=care/); await expect(table).toContainText('Synthetic care product');

  // No product pages, and no other product power, through the browser's own gateway.
  for (const path of ['new', productId]) { await page.goto(`${adminOrigin}/admin/products/${path}`); await expect(page.getByRole('heading', { name: /^(Edit|Create) product$/ })).toHaveCount(0); }
  expect((await page.request.put(`${adminOrigin}/api/admin/products/publish/${productId}`, { headers })).status()).toBe(403);
  expect((await page.request.get(`${adminOrigin}/api/admin/products/catalogue`)).status()).toBe(403);
});

test('an administrator sees which pharmacy turned a product off, and the pharmacy is told when it is no longer theirs', async ({ page, browser, request }) => {
  test.setTimeout(120000);
  // Stands in for Cloudinary, as in admin-workflows.spec.ts.
  await page.route('https://api.cloudinary.com/**', async route => {
    const publicId = /name="public_id"\r\n\r\n([^\r]+)/.exec(route.request().postData() ?? '')?.[1] ?? '';
    await request.post(`${commerceOrigin}/__fixture/media-asset?publicId=${encodeURIComponent(publicId)}`);
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' });
  });
  const sharp = createRequire(`${process.cwd()}/package.json`)('./backend/node_modules/sharp');
  const art: Buffer = await sharp({ create: { width: 24, height: 24, channels: 3, background: '#c0262f' } }).png().toBuffer();
  await login(page);
  expect((await page.request.post(adminOrigin + '/api/admin/auth/branches', { headers, data: { revision: 0, branch: { id: randomUUID(), name: 'Synthetic Pharmacy', enabled: false, areaIds: [] }, login: { username: 'synthetic-pharmacy', password: 'synthetic-test-password' } } })).ok()).toBeTruthy();
  const context = await browser.newContext(), pharmacy = await context.newPage();
  await login(pharmacy, 'synthetic-pharmacy', 'orders');
  expect((await pharmacy.request.post(adminOrigin + '/api/admin/products/pharmacy/availability', { headers, data: { id: productId, available: false } })).ok()).toBeTruthy();
  await pharmacy.goto(adminOrigin + '/admin/products'); await streamSettled(pharmacy);
  await page.goto(adminOrigin + '/admin/products'); await streamSettled(page);
  await expect(page.getByRole('table', { name: 'Product inventory' })).toContainText('Turned off by Synthetic Pharmacy');
  await page.setViewportSize({ width: 1440, height: 900 }); await page.screenshot({ path: '.verification-results/pharmacy-products-admin-1440.png', fullPage: true });
  // "Publish the next hidden ones too" leaves it on Draft as well.
  await page.evaluate(key => sessionStorage.setItem(key, '1'), 'almina-editor-keep-publishing');
  expect((await page.request.put(`${adminOrigin}/api/admin/products/${productId}`, { headers, data: { brand: 'Acme', productType: 'general' } })).status()).toBe(200);
  await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page);
  await page.waitForTimeout(500); await expect(page.getByRole('switch', { name: /^Draft/ })).not.toBeChecked();
  await page.goto(adminOrigin + '/admin/products'); await streamSettled(page);
  // Adding a photo with "go live" on does not sell again what a pharmacy turned off.
  await page.getByRole('switch', { name: 'Go live after adding a photo' }).click();
  await page.getByLabel('Photos for Synthetic care product', { exact: true }).setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: art });
  await expect(page.getByText('stays off: turned off by Synthetic Pharmacy', { exact: false })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Publish Synthetic care product' })).not.toBeChecked();
  expect((await page.request.post(adminOrigin + '/api/admin/products/visibility', { headers, data: { ids: [productId], live: false } })).ok()).toBeTruthy();
  await pharmacy.getByRole('switch', { name: 'Turn on Synthetic care product' }).click();
  await expect(pharmacy.getByText('An administrator now controls this product.', { exact: false })).toBeVisible();
  await expect(pharmacy.getByRole('table', { name: 'Products and stock' })).not.toContainText('Synthetic care product');
  // Hidden by the administrator it is an ordinary hidden product again, so the remembered choice applies.
  await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page);
  await expect(page.getByRole('switch', { name: /^Published/ })).toBeChecked();
  await context.close();
});

test('hide and publish do what was chosen when the page is out of date', async ({ page, request }) => {
  test.setTimeout(120000);
  await login(page);
  const elsewhere = async (live: boolean) => expect((await page.request.post(adminOrigin + '/api/admin/products/visibility', { headers, data: { ids: [productId], live } })).ok()).toBeTruthy();
  const shown = async () => (await request.get(`${commerceOrigin}/api/products/${productId}`)).status() === 200;
  const flips: string[] = []; page.on('request', sent => { if (sent.url().includes('/products/publish/')) flips.push(sent.url()); });
  await elsewhere(true); expect(await shown()).toBe(true);
  await page.goto(adminOrigin + '/admin/products'); await streamSettled(page);
  // The list says "Live"; the product has been hidden since. Hide keeps it hidden.
  await elsewhere(false);
  await page.getByRole('switch', { name: 'Hide Synthetic care product' }).click();
  await expect(page.getByText('Synthetic care product is hidden')).toBeVisible(); expect(await shown()).toBe(false);
  await page.reload(); await streamSettled(page);
  // The list says "Hidden"; the product has been published since. Publish keeps it on sale.
  await elsewhere(true);
  await page.getByRole('switch', { name: 'Publish Synthetic care product' }).click();
  await expect(page.getByText('Synthetic care product is live')).toBeVisible(); expect(await shown()).toBe(true);

  // The editor was opened while the product was on sale. Saving something else leaves it hidden, says so, and so does the next save.
  // The editor needs a brand and a type to publish, which the synthetic product lacks.
  expect((await page.request.put(`${adminOrigin}/api/admin/products/${productId}`, { headers, data: { brand: 'Acme', productType: 'general' } })).status()).toBe(200);
  await page.goto(`${adminOrigin}/admin/products/${productId}`); await streamSettled(page);
  await expect(page.getByRole('switch', { name: /^Published/ })).toBeChecked();
  await elsewhere(false);
  await page.getByRole('button', { name: 'Save & publish', exact: true }).click();
  await expect(page.getByText('Someone else hid this product meanwhile', { exact: false })).toBeVisible();
  await expect(page.getByRole('switch', { name: /^Draft/ })).not.toBeChecked(); expect(await shown()).toBe(false);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByText('Saved as draft')).toBeVisible(); expect(await shown()).toBe(false);
  // Choosing "Published" there is a decision, and puts it back.
  await page.getByRole('switch', { name: /^Draft/ }).click();
  await page.getByRole('button', { name: 'Save & publish', exact: true }).click();
  await expect(page.getByText('Saved and live')).toBeVisible(); expect(await shown()).toBe(true);
  // Put on Draft again by hand while somebody else published it: the choice is sent, although the page loaded it as hidden.
  await elsewhere(false); await page.reload(); await streamSettled(page);
  await elsewhere(true);
  await page.getByRole('switch', { name: /^Draft/ }).click(); await page.getByRole('switch', { name: /^Published/ }).click();
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByText('Saved as draft')).toBeVisible(); expect(await shown()).toBe(false);
  // Marked Prescription on a page that still shows it hidden, while on sale: it ends hidden, as the message says.
  await page.reload(); await streamSettled(page); await elsewhere(true);
  await page.getByRole('switch', { name: /^Draft/ }).click();
  await page.getByRole('group', { name: /^Type/ }).getByText('Prescription', { exact: false }).first().click();
  await page.getByRole('button', { name: 'Save & publish', exact: true }).click();
  await expect(page.getByText('saved as a draft', { exact: false })).toBeVisible(); expect(await shown()).toBe(false);
  expect(flips, 'no admin page sends the request that flips').toEqual([]);
});
