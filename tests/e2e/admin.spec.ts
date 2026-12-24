import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { test, expect, reset, state, login, streamSettled, commerceOrigin, adminOrigin, adminShopOrigin, customer, productId, confirmClick, saveProductButton, savedToast, chooseBrand } from './fixtures';
const localRequire = createRequire(process.cwd() + '/package.json');
const axe = readFileSync(localRequire.resolve('axe-core/axe.min.js'), 'utf8');

test.beforeEach(async ({ request }) => { await reset(request); });
test('authorized category edits refresh the warmed storefront cache and oversized uploads fail before mutation', async ({ page }) => {
  await page.goto(adminShopOrigin + '/categories');
  await expect(page.getByRole('link', { name: 'Synthetic category', exact: false }).first()).toBeVisible();
  await login(page);
  const changed = await page.request.put(adminOrigin + '/api/admin/category/aaaaaaaaaaaaaaaaaaaaaaaa', {
    headers: { origin: adminOrigin, 'x-csrf-protection': '1' }, data: { name: 'Updated synthetic category' },
  });
  expect(changed.status()).toBe(200);
  await page.goto(adminShopOrigin + '/categories');
  await expect(page.getByRole('link', { name: 'Updated synthetic category', exact: false }).first()).toBeVisible();
  const oversized = await page.request.post(adminOrigin + '/api/admin/banners', {
    headers: { origin: adminOrigin, 'x-csrf-protection': '1', 'content-type': 'application/json' },
    data: 'x'.repeat(4 * 1024 * 1024 + 1),
  });
  expect(oversized.status()).toBe(413);
});
// One independent viewport case per client: each case resets its own synthetic
// client, so provisioning must stay inside the real per-IP API quota instead of
// exhausting one bucket with four combined sessions.
for (const width of [360, 390, 768, 1280]) test(`administrator creation clears credentials and deactivation revokes access at ${width}px`, async ({ page, request }) => {
  await login(page);
  const browser = { origin: commerceOrigin, 'x-csrf-protection': '1' };
  const username = `synthetic-new-${width}`, password = 'synthetic-long-password';
  const branchId = randomUUID();
  expect((await page.request.put(adminOrigin + '/api/admin/auth/order-routing', { headers: { origin: adminOrigin, 'x-csrf-protection': '1' }, data: { revision: 0, active: false, branches: [{id: branchId, name: 'Synthetic branch', areaIds: []}], fallbackBranchId: branchId } })).ok()).toBeTruthy();
  await page.setViewportSize({ width, height: 900 }); await page.goto(adminOrigin + '/admin/users');
  await streamSettled(page);
  if (width < 768) {
    const more = page.getByRole('button', { name: 'More', exact: true });
    await more.click();
    const menu = page.getByRole('dialog', { name: 'All sections', exact: true });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await menu.getByRole('link', { name: 'Products', exact: true }).click();
    await expect(page).toHaveURL(adminOrigin + '/admin/products');
    await expect(menu).toBeHidden();
    await page.goto(adminOrigin + '/admin/users');
    await streamSettled(page);
  }
  await page.getByRole('link', { name: 'Skip to content', exact: true }).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#admin-main')).toBeFocused();
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => {
    const audit = (window as unknown as { axe: { run: (node: Element) => Promise<{ violations: { id: string }[] }> } }).axe;
    return (await audit.run(document.body)).violations.map(violation => violation.id);
  });
  expect(violations).toEqual([]);
  await page.locator('summary').filter({hasText:'Add administrator'}).click();
  await page.getByLabel('Name', { exact: true }).fill('Synthetic created administrator');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password (at least 12 characters)', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create administrator', exact: true }).focus(); await page.keyboard.press('Enter');
  const row = page.getByRole('row').filter({ hasText: username }); await expect(row).toBeVisible();
  await expect(page.getByLabel('Password (at least 12 characters)', { exact: true })).toHaveValue('');
  expect((await request.post(commerceOrigin + '/api/auth/login', { headers: browser, data: { username, password } })).status()).toBe(200);
  expect((await request.get(commerceOrigin + '/api/auth/me')).status()).toBe(200);
  await confirmClick(page, row.getByRole('button', { name: 'Deactivate account', exact: true }));
  await expect(row).toHaveCount(0);
  expect((await request.get(commerceOrigin + '/api/auth/me')).status()).toBe(401);
  expect((await request.post(commerceOrigin + '/api/auth/login', { headers: browser, data: { username, password } })).status()).toBe(401);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload(); await streamSettled(page); await expect(page.getByRole('heading', { name: 'Team & access', exact: true })).toBeVisible();
});
test('operations shows scoped measurements and unknown acceptance at all required widths, and denies staff', async ({ page }) => {
  await login(page);
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(adminOrigin + '/admin/operations');
    await streamSettled(page);
    await expect(page.getByRole('heading', { name: 'Operations', exact: true })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Database integrity candidates' })).toBeVisible();
    await expect(page.locator('main')).toContainText('Stock/order reconciliation requires');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('region', { name: 'API requests — five-minute buckets' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.reload();
    await streamSettled(page);
    await expect(page.getByRole('heading', { name: 'Operations', exact: true })).toBeVisible();
  }
  const response = await page.request.get(adminOrigin + '/api/admin/operations'); expect(response.status()).toBe(200);
  expect(JSON.stringify(await response.json())).not.toContain('customer');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(adminOrigin + '/admin/login');
  await login(page, 'synthetic-staff');
  expect((await page.request.get(adminOrigin + '/api/admin/operations')).status()).toBe(403);
});
test('admin login persists through reload and staff access remains scoped', async ({ page }) => {
  await page.goto(adminOrigin + '/admin/orders');
  await expect(page).toHaveURL(adminOrigin + '/admin/login');
  await page.getByLabel('Username', { exact: true }).fill('synthetic-admin');
  await page.getByLabel('Password', { exact: true }).fill('wrong-synthetic-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('main')).toContainText('Invalid username or password.');
  await login(page);
  await page.reload();
  await streamSettled(page);
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(adminOrigin + '/admin/login');
  await login(page, 'synthetic-staff');
  expect((await page.request.get(adminOrigin + '/api/admin/auth/users')).status()).toBe(403);
});
test('admin order update reaches the real writer and prevents cancellation after dispatch', async ({ page, request }) => {
  const created = await request.post(commerceOrigin + '/api/orders', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' },
    data: { customer, items: [{ productId, quantity: 2 }], idempotencyKey: randomUUID() } });
  expect(created.status()).toBe(201);
  const order = await created.json() as { id: string };
  await login(page);
  await page.goto(adminOrigin + '/admin/orders/' + order.id);
  await streamSettled(page);
  await page.locator('summary').filter({hasText:'Contribution reporting'}).click();
  await expect(page.getByText('No costs recorded.',{exact:false})).toBeVisible();
  await page.getByRole('textbox',{name:'Product cost (AED)',exact:true}).fill('12.30');
  await page.getByRole('textbox',{name:'Fulfilment cost (AED)',exact:true}).fill('2');
  await page.getByRole('textbox',{name:'Payment and other fees (AED)',exact:true}).fill('0');
  await page.getByRole('button',{name:'Save actual costs',exact:true}).click();
  await expect(page.getByText('Costs saved. Order prices and stock are unchanged.',{exact:true})).toBeVisible();
  await page.reload(); await streamSettled(page);
  await page.locator('summary').filter({hasText:'Contribution reporting'}).click();
  await expect(page.getByRole('textbox',{name:'Product cost (AED)',exact:true})).toHaveValue('12.30');
  const lines = page.getByRole('table', { name: 'Recorded order lines' });
  // The synthetic product has no photo, so its line shows the placeholder rather than a broken picture.
  await expect(lines.getByTitle('No picture')).toBeVisible();
  await expect(lines.getByRole('columnheader', { name: 'Charged unit price (AED)' })).toBeVisible();
  await expect(lines.getByRole('cell', { name: '20.00', exact: true })).toBeVisible();
  await expect(lines.getByRole('cell', { name: '40.00', exact: true })).toBeVisible();
  await page.screenshot({ path: '.verification-results/admin-order-price.jpg', type: 'jpeg', fullPage: true });
  await page.getByRole('textbox', { name: 'Bill number', exact: true }).fill('12345');
  await page.getByRole('textbox', { name: /Dispatched by/ }).fill('Amal K.');
  await page.getByRole('spinbutton', { name: 'Bill amount (AED)', exact: true }).fill('40');
  await confirmClick(page, page.getByRole('button', { name: 'Dispatch order', exact: true }));
  await expect(savedToast(page)).toBeVisible();
  expect((await state(request)).orders[0]!.status).toBe('dispatched');
  await page.getByText('Administrator override: set the status manually').click();
  await expect(page.getByRole('combobox', { name: 'Order status', exact: true })).toHaveValue('dispatched');
  await page.reload();
  await streamSettled(page);
  await page.getByText('Administrator override: set the status manually').click();
  await expect(page.getByRole('combobox', { name: 'Order status', exact: true })).toHaveValue('dispatched');
  await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
  const cancelDialog = page.getByRole('dialog');
  // Staff must say why: the customer is emailed the reason.
  await cancelDialog.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await expect(cancelDialog.getByRole('alert')).toContainText('Choose why the order is being cancelled');
  await cancelDialog.getByRole('combobox', { name: 'Why is it being cancelled?' }).selectOption('out_of_stock');
  await cancelDialog.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await expect(cancelDialog.getByRole('alert')).toContainText('Type your name');
  await cancelDialog.getByRole('textbox', { name: /Your name/ }).fill('Amal K.');
  await cancelDialog.getByRole('button', { name: 'Cancel order', exact: true }).click();
  // An administrator also has to type the order number: cancelling cannot be undone.
  await expect(cancelDialog.getByRole('alert')).toContainText('to confirm');
  await cancelDialog.getByRole('textbox', { name: /^Type OD\d+ to confirm$/ }).fill((await state(request)).orders[0]!.orderId);
  await cancelDialog.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await expect(page.getByText('This record has changed or the action is unavailable.').first()).toBeVisible();
  const result = await state(request); expect(result.orders[0]!.status).toBe('dispatched'); expect(result.stock).toBe(2);
  await page.goto(adminOrigin+'/admin/growth');
  await page.getByRole('tab',{name:'Reports',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Sales less recorded costs',exact:true})).toBeVisible();
  await expect(page.getByText('1 of 1 dispatched orders have their costs and VAT recorded.',{exact:false})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Customers who came back',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Website activity',exact:true})).toBeVisible();

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(adminOrigin + '/admin/login');
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
  await login(page, 'synthetic-staff');
  expect((await page.request.get(adminOrigin + '/api/admin/orders/' + order.id)).status()).toBe(404);
});

test('a pharmacist supplies fewer units after agreeing it with the customer, then dispatches the new amount', async ({ page, request }) => {
  const created = await request.post(commerceOrigin + '/api/orders', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' },
    data: { customer, items: [{ productId, quantity: 2 }], idempotencyKey: randomUUID() } });
  expect(created.status()).toBe(201);
  const order = await created.json() as { id: string };
  await login(page);
  await page.goto(adminOrigin + '/admin/orders/' + order.id);
  await streamSettled(page);
  await page.getByRole('button', { name: 'Some items unavailable?', exact: true }).click();
  const quantity = page.getByRole('combobox', { name: /^Quantity to send:/ });
  await quantity.selectOption('0');
  await expect(page.getByText('Nothing would be sent. Cancel the order instead.')).toBeVisible();
  await quantity.selectOption('1');
  // The product name keeps its room beside the quantity.
  expect((await quantity.boundingBox())!.width).toBeLessThan(120);
  await expect(page.getByText('New total AED 20.00. Collect AED 20.00 on delivery.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Why?' }).fill('Only one on the shelf');
  await page.getByRole('checkbox', { name: 'I called the customer and they agreed to this change.' }).check();
  await page.screenshot({ path: '.verification-results/admin-order-adjust.jpg', type: 'jpeg', fullPage: true });
  // Nothing is saved until the effect has been read and confirmed.
  await page.getByRole('textbox', { name: /Your name/ }).fill('Amal K.');
  await page.getByRole('button', { name: 'Review change', exact: true }).click();
  const prompt = page.getByRole('alertdialog');
  await expect(prompt).toContainText('2 → 1');
  await expect(prompt).toContainText('This cannot be undone');
  await expect(prompt.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: `.verification-results/admin-order-adjust-confirm-${width}.jpg`, type: 'jpeg' });
  }
  await prompt.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(prompt).toBeHidden();
  await page.reload(); await streamSettled(page);
  await expect(page.getByText('Supplying less than ordered', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Some items unavailable?', exact: true }).click();
  await quantity.selectOption('1');
  await page.getByRole('textbox', { name: 'Why?' }).fill('Only one on the shelf');
  await page.getByRole('checkbox', { name: 'I called the customer and they agreed to this change.' }).check();
  await page.getByRole('textbox', { name: /Your name/ }).fill('Amal K.');
  await confirmClick(page, page.getByRole('button', { name: 'Review change', exact: true }));
  await expect(page.getByText('Supplying less than ordered', { exact: true })).toBeVisible();
  await page.reload(); await streamSettled(page);
  await expect(page.getByText(': 1 of 2')).toBeVisible();
  for (const width of [360, 390, 820]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (width === 360) await page.screenshot({ path: '.verification-results/admin-order-adjusted-mobile.jpg', type: 'jpeg', fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: '.verification-results/admin-order-adjusted.jpg', type: 'jpeg', fullPage: true });
  await page.getByRole('textbox', { name: 'Bill number', exact: true }).fill('12345');
  await page.getByRole('textbox', { name: /Pharmacist name|Dispatched by/ }).fill('Amal K.');
  await page.getByRole('spinbutton', { name: /^Bill amount \(AED\)/ }).fill('20');
  await confirmClick(page, page.getByRole('button', { name: 'Dispatch order', exact: true }));
  await expect(savedToast(page)).toBeVisible();
  expect((await state(request)).orders[0]!.status).toBe('dispatched');
  await expect(page.getByRole('button', { name: 'Some items unavailable?', exact: true })).toHaveCount(0);
});

test('admin stock adjustment requires a reason, preserves the retry receipt and rejects stale stock', async ({ page, request }) => {
  await login(page);
  await page.goto(adminOrigin + '/admin/products/' + productId);
  await streamSettled(page);
  await chooseBrand(page);
  await page.getByLabel('Stock', { exact: true }).fill('7');
  await page.getByLabel(/^Reason for stock change/).selectOption('Stock count');
  const saving = page.waitForRequest(request => request.method() === 'PUT' && request.url() === adminOrigin + '/api/admin/products/' + productId);
  await saveProductButton(page).click();
  const payload = (await saving).postData() ?? '';
  expect(payload).not.toMatch(/name="(?:vat|featured|barcode)"/);
  await expect(savedToast(page)).toBeVisible();
  expect((await state(request)).stock).toBe(7);
  const response = await page.request.put(adminOrigin + '/api/admin/products/' + productId, {
    headers: { origin: adminOrigin, 'x-csrf-protection': '1' },
    data: { stock: 9, expectedStock: 4, stockReason: 'Outdated count', inventoryKey: randomUUID() },
  });
  expect(response.status()).toBe(409); expect((await state(request)).stock).toBe(7);
});

test('photos of a live product can be removed one by one and added to, and the product can be deleted after confirming', async ({ page, request }) => {
  const { createRequire } = await import('node:module'); const require = createRequire(`${process.cwd()}/package.json`);
  const sharp = require('./backend/node_modules/sharp');
  const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffffff' } }).png().toBuffer();
  await login(page);
  await page.route('https://api.cloudinary.com/**', async route => {
    const publicId = /name="public_id"\r\n\r\n([^\r]+)/.exec(route.request().postData() ?? '')?.[1] ?? '';
    await request.post(`${commerceOrigin}/__fixture/media-asset?publicId=${encodeURIComponent(publicId)}`);
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' });
  });
  const photos = async () => (await (await page.request.get(adminOrigin + '/api/admin/products/' + productId)).json()).cloudinaryImages as string[];
  await page.goto(adminOrigin + '/admin/products/' + productId);
  await expect(page.locator('#product-photos')).toBeEnabled();
  // The barcode sits at the top as plain, copyable text; it is not a form field and is not sent with the save.
  await expect(page.getByRole('heading', { name: 'Edit product' }).locator('xpath=following::*[@data-copy-value][1]')).toHaveText('123');
  await expect(page.getByRole('button', { name: 'Copy barcode' })).toBeVisible();
  await expect(page.locator('input[name="barcode"]')).toHaveCount(0);
  // Two photos in one save (the first upload of a product with no stored photos replaces the legacy set).
  await page.locator('#product-photos').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: image }, { name: 'b.png', mimeType: 'image/png', buffer: image }]);
  await page.getByRole('button', { name: 'Save product photos', exact: true }).click();
  await expect(page.getByText(/Product photos saved/).first()).toBeVisible();
  const two = await photos(); expect(two).toHaveLength(2);
  await page.reload();
  await expect(page.getByRole('list', { name: 'Current photos' }).getByRole('listitem')).toHaveCount(2);
  // Remove the first one; the save button wakes up, and nothing is sent until it is pressed.
  await expect(page.getByRole('button', { name: 'Save product photos', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Remove current photo 1' }).click();
  await expect(page.getByRole('list', { name: 'Current photos' }).getByRole('listitem')).toHaveCount(1);
  // The last remaining photo cannot be removed.
  await expect(page.getByRole('button', { name: 'Remove current photo 1' })).toBeDisabled();
  await page.getByRole('button', { name: 'Save product photos', exact: true }).click();
  await expect(page.getByText(/Photos updated/).first()).toBeVisible();
  expect(await photos()).toEqual([two[1]]);
  // Add one back.
  await page.reload();
  await expect(page.locator('#product-photos')).toBeEnabled();
  await page.locator('#product-photos').setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: image });
  await page.getByRole('button', { name: 'Save product photos', exact: true }).click();
  await expect(page.getByText(/Photos updated/).first()).toBeVisible();
  const added = await photos(); expect(added).toHaveLength(2); expect(added[0]).toBe(two[1]);
  // Delete: cancelling keeps the product, confirming removes it from the list; stock is untouched.
  await page.reload();
  await expect(page.locator('#product-photos')).toBeEnabled();
  await page.getByRole('button', { name: 'Delete product', exact: true }).click();
  await page.getByRole('button', { name: /^Cancel/ }).click();
  expect((await page.request.get(adminOrigin + '/api/admin/products/' + productId)).status()).toBe(200);
  await page.getByRole('button', { name: 'Delete product', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete product', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);
  await expect(page.getByRole('table', { name: 'Product inventory' })).toContainText('No products match');
  expect((await state(request)).stock).toBe(4);
});

test('authenticated Cloudinary replacement works through the gateway and archive preserves stock', async ({ page, request }) => {
  const { createRequire } = await import('node:module'); const require = createRequire(`${process.cwd()}/package.json`);
  const sharp = require('./backend/node_modules/sharp');
  const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffffff' } }).png().toBuffer();
  await login(page);
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>(resolve => { releaseScripts = resolve; });
  await page.route('**/*.js', async route => { await scriptsReady; await route.continue(); });
  await page.goto(adminOrigin + '/admin/products/' + productId, { waitUntil: 'commit' });
  try {
    // Uploads stay off until the page is interactive.
    await expect(page.locator('button').filter({hasText:'Save product photos'})).toBeDisabled();
  } finally { releaseScripts(); }
  await expect(page.locator('#product-photos')).toBeEnabled();
  await page.getByText('Upload recovery', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Clear local upload review', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Save product photos', exact: true })).toBeVisible();
  await page.locator('#product-photos').setInputFiles({ name: 'reviewed.png', mimeType: 'image/png', buffer: image });
  // The browser sends the photo straight to Cloudinary; the test stands in for Cloudinary and records the asset.
  const direct: string[] = [], viaGateway: string[] = [];
  await page.route('https://api.cloudinary.com/**', async route => {
    const body = route.request().postData() ?? '';
    const publicId = /name="public_id"\r\n\r\n([^\r]+)/.exec(body)?.[1] ?? '';
    direct.push(publicId);
    await request.post(`${commerceOrigin}/__fixture/media-asset?publicId=${encodeURIComponent(publicId)}`);
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' });
  });
  page.on('request', req => { if (req.method() === 'POST' && new URL(req.url()).pathname === `/api/admin/media/products/${productId}`) viaGateway.push(req.url()); });
  await page.getByRole('button', { name: 'Save product photos', exact: true }).click();
  await expect(page.getByText(/Product photos saved/).first()).toBeVisible();
  expect(direct).toHaveLength(1); expect(direct[0]).toMatch(/^almina\/products\/[a-f0-9-]{36}-0$/);
  expect(viaGateway, 'no photo bytes go through the gateway or the API').toEqual([]);
  const product = await (await page.request.get(adminOrigin + '/api/admin/products/' + productId)).json();
  expect(product.cloudinaryImages[0]).toMatch(/^https:\/\/res.cloudinary.com\/synthetic\/image\/upload\/v1\/almina\/products\//);
  expect(product.mediaRevision).toBe(1); expect((await state(request)).stock).toBe(4);
  await page.goto(adminOrigin + '/admin/products');
  await streamSettled(page);
  await page.getByRole('button', { name: /^More actions for/ }).click();
  await confirmClick(page, page.getByRole('menuitem', { name: /^Archive/ }));
  await expect(page.getByRole('table', { name: 'Product inventory' })).toContainText('No products match');
  expect((await state(request)).stock).toBe(4);
  const unpublished = await page.request.put(adminOrigin + '/api/admin/products/publish/' + productId, { headers: { origin: adminOrigin, 'x-csrf-protection': '1' }, data: {} });
  expect(unpublished.status()).toBe(409);
});
