import { test, expect, reset, login, streamSettled, adminOrigin, productId } from './fixtures';

test.beforeEach(async ({ request }) => { await reset(request); });

test('inventory search and view tabs preserve search scope across navigation and reload', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Quick search', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Quick search', exact: true }).getByRole('textbox', { name: 'Quick search', exact: true });
  await search.fill('Synthetic');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/admin\/products\?q=Synthetic$/);
  await streamSettled(page);
  const views = page.getByRole('navigation', { name: 'Inventory views' });
  await views.getByRole('link', { name: /^Out of stock/ }).click();
  await expect(page).toHaveURL(/view=outofstock&q=Synthetic/);
  await streamSettled(page);
  await expect(views.getByRole('link', { name: /^Out of stock/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('searchbox', { name: 'Search products', exact: true })).toHaveValue('Synthetic');
  await page.reload();
  await streamSettled(page);
  await expect(views.getByRole('link', { name: /^Out of stock/ })).toHaveAttribute('aria-current', 'page');
  await views.getByRole('link', { name: /^All products/ }).click();
  await streamSettled(page);
  await expect(page.getByRole('table', { name: 'Product inventory' })).toContainText('Synthetic care product');
  const more = page.getByRole('button', { name: 'More actions for Synthetic care product', exact: true });
  await more.click();
  const actions = page.getByRole('menu');
  await expect(actions.getByRole('menuitem', { name: 'Edit product', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(actions).toBeHidden();
  await expect(more).toBeFocused();
});

for (const width of [360, 390, 768, 1440]) test(`product editor preserves edits when extra fields close and reopen at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.goto(`${adminOrigin}/admin/products/${productId}`);
  await streamSettled(page);
  const extra = page.locator('summary').filter({ hasText: 'More details' });
  await expect(extra).toBeVisible();
  const name = page.getByRole('textbox', { name: 'Product name', exact: true });
  await name.fill('Unsaved synthetic edit');
  await expect(page.getByRole('spinbutton', { name: 'Price incl. VAT (AED)', exact: true })).toBeVisible();
  await extra.focus();
  await page.keyboard.press('Enter');
  const family = page.getByRole('textbox', { name: 'Product family key (optional)', exact: true });
  await expect(family).toBeVisible();
  await family.fill('unsaved-family');
  await extra.click();
  await expect(family).toBeHidden();
  await expect(name).toHaveValue('Unsaved synthetic edit');
  await extra.click();
  await expect(family).toHaveValue('unsaved-family');
  await expect(page.locator('[name="expectedStock"]')).toHaveCount(1);
  await expect(page.locator('[name="inventoryKey"]')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('commerce overview uses actual period reports, ranked products and keyboard-readable charts', async ({ page, request }) => {
  const { randomUUID } = await import('node:crypto');
  const { commerceOrigin, customer } = await import('./fixtures');
  for (let index = 0; index < 2; index++) {
    const created = await request.post(commerceOrigin + '/api/orders', {
      headers: { origin: commerceOrigin, 'x-csrf-protection': '1' },
      data: { customer, items: [{ productId, quantity: 1 }], idempotencyKey: randomUUID() },
    });
    expect(created.status()).toBe(201);
  }
  await login(page);
  const salesHeading = page.getByRole('heading', { name: 'Sales overview', exact: true });
  const rankedHeading = page.getByRole('heading', { name: 'Most ordered products', exact: true });
  await expect(salesHeading).toBeVisible();
  await expect(rankedHeading).toBeVisible();
  const sales = salesHeading.locator('xpath=ancestor::section[1]');
  const ranked = rankedHeading.locator('xpath=ancestor::section[1]');
  await expect(ranked).toContainText('Synthetic care product');
  await expect(ranked).toContainText('2 units ordered');
  await expect(page.getByRole('heading', { name: 'System health', exact: true })).toHaveCount(0);
  const period = page.getByRole('combobox', { name: 'Report period', exact: true });
  await period.click();
  await page.getByRole('option', { name: 'Last 7 days', exact: true }).click();
  await expect(page).toHaveURL(adminOrigin + '/admin?days=7');
  await streamSettled(page);
  await expect(period).toContainText('Last 7 days');
  const chart = sales.getByRole('application');
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await expect(sales.locator('.recharts-tooltip-wrapper')).toContainText('AED');
  await page.getByRole('button', { name: 'Line', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Line', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Orders', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export report', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('almina-orders-7-days.csv');
  await page.reload(); await streamSettled(page);
  await expect(ranked).toContainText('2 units ordered');
});

test('admin dropdowns show their arrow and reports fit a phone with visible bars', async ({ page, request }) => {
  const { randomUUID } = await import('node:crypto');
  const { commerceOrigin, customer } = await import('./fixtures');
  const created = await request.post(commerceOrigin + '/api/orders', {
    headers: { origin: commerceOrigin, 'x-csrf-protection': '1' },
    data: { customer, items: [{ productId, quantity: 1 }], idempotencyKey: randomUUID() },
  });
  expect(created.status()).toBe(201);
  await login(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const loaded: string[] = [];
  page.on('request', item => { if (item.url().includes('/api/growth/admin/')) loaded.push(item.url()); });
  await page.goto(adminOrigin + '/admin/growth');
  const pageType = page.getByRole('combobox', { name: 'Page type', exact: true });
  await expect(pageType).toBeVisible();
  // A background image that fails to parse computes to "none", which is how the arrow went missing.
  expect(await pageType.evaluate(node => getComputedStyle(node).backgroundImage)).toContain('data:image/svg+xml');
  expect((await pageType.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Unopened tabs do not load.
  expect(loaded.filter(url => /metrics|layout|rewards|retention|reviews/.test(url))).toEqual([]);

  // An edit survives a visit to another tab.
  await page.getByLabel('Title', { exact: true }).fill('Unsaved synthetic title');
  await page.getByRole('tab', { name: 'Reports', exact: true }).click();
  const chart = page.getByRole('img', { name: /^Daily order value/ });
  await expect(chart).toBeVisible();
  expect(await chart.locator('span').last().evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('tab', { name: 'Pages & campaigns', exact: true }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Unsaved synthetic title');
});

test('products fit a tablet and banners say where they show', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(adminOrigin + '/admin/products'); await streamSettled(page);
  await expect(page.getByRole('table', { name: 'Product inventory' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto(adminOrigin + '/admin/banners'); await streamSettled(page);
  await expect(page.getByText('Customers see the newest eight banners in their language.')).toBeVisible();
});

test('staff order totals come from every order they may open', async ({ page, request }) => {
  const { randomUUID } = await import('node:crypto');
  const { commerceOrigin, customer } = await import('./fixtures');
  const created = await request.post(commerceOrigin + '/api/orders', {
    headers: { origin: commerceOrigin, 'x-csrf-protection': '1' },
    data: { customer, items: [{ productId, quantity: 1 }], idempotencyKey: randomUUID() },
  });
  expect(created.status()).toBe(201);
  // The tiles once counted only the latest 25. This account covers City B, so the City A order above stays out of its total.
  expect((await request.post(commerceOrigin + '/__fixture/repeat-order', { data: { count: 30, city: 'City B' } })).ok()).toBe(true);
  await login(page, 'synthetic-staff');
  const stages = page.getByRole('list', { name: 'Orders by stage' });
  const pending = stages.locator('a[href*="status=pending"]');
  await expect(pending).toContainText('Waiting to be confirmed');
  await expect(pending.getByText('30', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sales overview' })).toHaveCount(0);
});

test('a page that cannot be published says which field to check', async ({ page }) => {
  await login(page);
  await page.goto(adminOrigin + '/admin/growth');
  await expect(page.getByRole('combobox', { name: 'Page type', exact: true })).toBeVisible();
  await page.getByLabel('Publish this page', { exact: true }).check();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const alert = page.locator('form').getByRole('alert');
  await expect(alert).toContainText(/Check “[^”]+”, then save again\./);
  await expect(alert).not.toContainText(/"code"|"path"/);
});
