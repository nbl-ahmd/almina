import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { test, expect, reset, login, adminOrigin, adminShopOrigin, productId, confirmClick, saveProductButton, savedToast, chooseBrand, storage, streamSettled } from './fixtures';

const localRequire = createRequire(process.cwd() + '/package.json');
const axe = readFileSync(localRequire.resolve('axe-core/axe.min.js'), 'utf8');
const sectionId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const pixel = { name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
test.beforeEach(async ({ request }) => { await reset(request); });

const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
async function accessible(page: Page, include: string) {
  await page.addScriptTag({ content: axe });
  const violations = await page.evaluate(async selector => {
    const run = (window as unknown as { axe: { run: (context: string, options: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe;
    return (await run.run(selector, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.filter(item => ['serious', 'critical'].includes(item.impact)).map(item => `${item.id}: ${item.nodes.map(node => node.target.join(' ')).join(', ')}`);
  }, include);
  expect(violations).toEqual([]);
}
async function save(page: Page) {
  await saveProductButton(page).click();
  await expect(savedToast(page)).toBeVisible();
}

test('staff build the three levels, place a product, and shoppers browse them in both languages', async ({ page, request, context }) => {
  test.setTimeout(150000);
  await login(page);
  const direct = await storage(page, request);
  // The fixture database was just reset behind the website's back, so save once to refresh its shared category lists.
  expect((await page.request.put(adminOrigin + `/api/admin/category/${sectionId}`, { headers: { origin: adminOrigin, 'x-csrf-protection': '1' }, data: { name: 'Synthetic category' } })).status()).toBe(200);
  const shop = await context.newPage();
  // A shopper who already chose "Browse first", so the delivery sheet does not cover the page.
  await shop.addInitScript(() => localStorage.setItem('almina.delivery-skip.v1', String(Date.now())));

  // Before any main category exists the shop keeps its flat list, and the old category address works.
  await shop.goto(adminShopOrigin + '/categories');
  await expect(shop.getByRole('heading', { name: 'Shop by category' })).toBeVisible();
  await expect(shop.getByRole('navigation', { name: 'Main categories' })).toHaveCount(0);

  await page.goto(adminOrigin + '/admin/categories');
  await streamSettled(page);
  await page.getByRole('button', { name: 'Add main category', exact: true }).click();
  const main = page.getByRole('dialog', { name: 'Add main category' });
  await main.getByLabel('Name (English)', { exact: true }).fill('Beauty Care');
  await main.getByLabel('Name (Arabic)', { exact: true }).fill('العناية بالجمال');
  await main.getByLabel('Icon', { exact: true }).setInputFiles(pixel);
  await main.getByRole('button', { name: 'Add main category', exact: true }).click();
  await expect(main).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Beauty Care', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'More actions for Synthetic category', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit Synthetic category', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit section' });
  await edit.getByLabel('Main category', { exact: true }).selectOption({ label: 'Beauty Care' });
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(edit).toBeHidden();
  const beauty = page.getByRole('region', { name: 'Beauty Care', exact: true });
  await expect(beauty.getByRole('group', { name: 'Synthetic category', exact: true })).toBeVisible();

  await beauty.getByRole('button', { name: 'Add subcategory to Synthetic category', exact: true }).click();
  const sub = page.getByRole('dialog', { name: 'Add subcategory' });
  await sub.getByLabel('Name (English)', { exact: true }).fill('Shampoo');
  await sub.getByLabel('Name (Arabic)', { exact: true }).fill('الشامبو');
  await sub.getByLabel('Picture', { exact: true }).setInputFiles(pixel);
  await sub.getByRole('button', { name: 'Add subcategory', exact: true }).click();
  await expect(sub).toBeHidden();
  await expect(beauty.getByRole('group', { name: 'Shampoo', exact: true }).locator('img')).toHaveAttribute('src', /almina\/categories\//);
  expect(direct.uploads).toHaveLength(2);
  expect(direct.viaServer, 'no picture bytes go through the web gateway').toEqual([]);
  // A name already used at the same level is explained, not duplicated.
  await beauty.getByRole('button', { name: 'Add subcategory to Synthetic category', exact: true }).click();
  await sub.getByLabel('Name (English)', { exact: true }).fill('shampoo');
  await sub.getByRole('button', { name: 'Add subcategory', exact: true }).click();
  await expect(sub.getByRole('alert')).toContainText('already used at this level');
  await sub.getByRole('button', { name: 'Cancel', exact: true }).click();
  await accessible(page, 'main');

  // The editor offers one searchable list of full paths.
  await page.goto(adminOrigin + `/admin/products/${productId}`);
  await streamSettled(page);
  const category = page.getByRole('combobox', { name: 'Category', exact: true });
  await expect(category).toContainText('Beauty Care › Synthetic category (no subcategory)');
  await category.click();
  await page.keyboard.type('beauty shampoo');
  await page.keyboard.press('Enter');
  await expect(category).toContainText('Beauty Care › Synthetic category › Shampoo');
  await chooseBrand(page);
  await save(page);
  await page.reload();
  await expect(category).toContainText('Beauty Care › Synthetic category › Shampoo');

  await shop.goto(adminShopOrigin + '/categories');
  const rail = shop.getByRole('navigation', { name: 'Main categories' });
  await expect(rail.getByRole('link', { name: 'Beauty Care' })).toHaveAttribute('aria-current', 'page');
  await expect(shop.getByRole('heading', { level: 1, name: 'Beauty Care' })).toBeVisible();
  await expect(shop.getByRole('heading', { level: 2, name: 'Synthetic category' })).toBeVisible();
  // Every stocked section and subcategory is one link away, whichever main category the browser shows.
  const index = shop.getByRole('region', { name: 'All categories' });
  await expect(index.getByRole('link', { name: 'Synthetic category', exact: true })).toBeVisible();
  await expect(index.getByRole('link', { name: 'Shampoo', exact: true })).toHaveAttribute('href', /\/categories\/shampoo--[a-f0-9]{24}$/);
  await accessible(shop, 'main');
  for (const width of [360, 390, 768, 1280]) { await shop.setViewportSize({ width, height: 900 }); await noOverflow(shop); }
  if (process.env.SHOT_DIR) {
    await shop.setViewportSize({ width: 1280, height: 900 }); await index.screenshot({ path: `${process.env.SHOT_DIR}/index-desktop.png` });
    await shop.setViewportSize({ width: 390, height: 800 }); await index.screenshot({ path: `${process.env.SHOT_DIR}/index-mobile.png` });
    await shop.setViewportSize({ width: 1280, height: 900 });
  }
  await shop.locator('.subcategory-tile').filter({ hasText: 'Shampoo' }).click();
  await expect(shop).toHaveURL(/\/categories\/shampoo--[a-f0-9]{24}$/);
  await expect(shop).toHaveTitle('Shampoo Products Online in UAE & Ras Al Khaimah | Al Mina Pharmacy');
  await expect(shop.getByRole('heading', { level: 1, name: 'Shampoo' })).toBeVisible();
  await expect(shop.getByRole('link', { name: 'Synthetic care product' }).first()).toBeVisible();
  const trail = shop.getByRole('navigation', { name: 'Breadcrumb' });
  for (const step of ['Categories', 'Beauty Care', 'Synthetic category']) await expect(trail.getByRole('link', { name: step, exact: true })).toBeVisible();
  await expect(shop.getByRole('navigation', { name: 'Subcategories in Synthetic category' }).getByRole('link', { name: 'Shampoo' })).toHaveAttribute('aria-current', 'page');
  const subcategoryUrl = shop.url();
  await accessible(shop, 'main');
  await shop.setViewportSize({ width: 360, height: 800 });
  await noOverflow(shop);
  await shop.setViewportSize({ width: 1280, height: 900 });

  // A main category lists everything in its sections, and narrows by section.
  await shop.goto(adminShopOrigin + '/categories');
  await shop.getByRole('link', { name: 'View all Beauty Care products', exact: true }).first().click();
  await expect(shop).toHaveURL(/\/categories\/beauty-care--[a-f0-9]{24}$/);
  await expect(shop.getByRole('heading', { level: 1, name: 'Beauty Care' })).toBeVisible();
  await expect(shop.getByRole('link', { name: 'Synthetic care product' }).first()).toBeVisible();
  await expect(shop.getByRole('navigation', { name: 'Sections in Beauty Care' }).getByRole('link', { name: 'Synthetic category' })).toBeVisible();
  await expect(shop.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Categories', exact: true })).toBeVisible();
  const mainUrl = shop.url();
  await accessible(shop, 'main');
  for (const width of [360, 768, 1280]) { await shop.setViewportSize({ width, height: 900 }); await noOverflow(shop); }

  // The desktop menu: main categories, then sections, then subcategories, by pointer and by keyboard.
  await shop.goto(adminShopOrigin + '/');
  const trigger = shop.getByRole('button', { name: 'Shop by category', exact: true });
  await trigger.click();
  const menu = shop.getByRole('dialog', { name: 'Shop by category' });
  await expect(menu.getByRole('list', { name: 'Sections in Beauty Care' }).getByRole('link', { name: 'Synthetic category' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Shampoo', exact: true })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'All Synthetic category', exact: true })).toBeVisible();
  await accessible(shop, '.mega-menu');
  await shop.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await menu.getByRole('link', { name: 'Beauty Care', exact: true }).click();
  await expect(shop).toHaveURL(mainUrl);
  await expect(menu).toBeHidden();
  await trigger.click();
  await menu.getByRole('link', { name: 'Shampoo', exact: true }).click();
  await expect(shop).toHaveURL(subcategoryUrl);
  // One address per language answers the menu; anything else is refused.
  const answered = await shop.request.get(adminShopOrigin + '/api/category-menu?locale=en');
  expect(answered.headers()['cache-control']).toBe('public, max-age=60, s-maxage=120');
  for (const query of ['', '?locale=fr', '?locale=en&x=1']) expect((await shop.request.get(adminShopOrigin + '/api/category-menu' + query)).status()).toBe(400);
  // On a phone the menu lists the main categories, and each opens its products.
  await shop.setViewportSize({ width: 390, height: 844 });
  await shop.goto(adminShopOrigin + '/');
  await shop.getByRole('button', { name: 'Open shopping menu', exact: true }).click();
  await shop.getByRole('dialog').getByRole('link', { name: 'Beauty Care', exact: true }).click();
  await expect(shop).toHaveURL(mainUrl);
  await shop.setViewportSize({ width: 1280, height: 900 });

  // The section address shared before the hierarchy still lists the same product.
  await shop.goto(adminShopOrigin + `/categories/synthetic-category--${sectionId}`);
  await expect(shop.getByRole('link', { name: 'Synthetic care product' }).first()).toBeVisible();
  await shop.goto(adminShopOrigin + '/products/synthetic-care-product--PD0001');
  await expect(shop.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Shampoo', exact: true })).toBeVisible();

  await context.addCookies([{ name: 'almina_lang', value: 'ar', url: adminShopOrigin }]);
  await shop.setViewportSize({ width: 390, height: 844 });
  await shop.goto(adminShopOrigin + '/categories');
  await expect(shop.getByRole('heading', { level: 1, name: 'العناية بالجمال' })).toBeVisible();
  await expect(shop.locator('.subcategory-tile').filter({ hasText: 'الشامبو' })).toBeVisible();
  await noOverflow(shop);
  // In Arabic the rail sits on the right.
  const [railBox, panelBox] = await Promise.all([shop.locator('.category-rail').boundingBox(), shop.locator('.category-panel').boundingBox()]);
  expect(railBox!.x).toBeGreaterThan(panelBox!.x);
  await context.clearCookies({ name: 'almina_lang' });

  // Hiding the main category removes its sections and products until it is shown again.
  await page.goto(adminOrigin + '/admin/categories');
  await streamSettled(page);
  await page.getByRole('button', { name: 'More actions for Beauty Care', exact: true }).click();
  await confirmClick(page, page.getByRole('menuitem', { name: 'Hide from shop', exact: true }));
  await expect(page.getByText('Beauty Care hidden', { exact: true })).toBeVisible();
  expect((await shop.goto(subcategoryUrl))!.status()).toBe(404);
  expect((await shop.goto(mainUrl))!.status()).toBe(404);
  await shop.goto(adminShopOrigin + '/products/synthetic-care-product--PD0001');
  await expect(shop.getByRole('link', { name: 'Synthetic care product' })).toHaveCount(0);
  await page.getByRole('button', { name: 'More actions for Beauty Care', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Show in shop', exact: true }).click();
  await expect(page.getByText('Beauty Care is visible', { exact: true })).toBeVisible();
  await shop.goto(subcategoryUrl);
  await expect(shop.getByRole('link', { name: 'Synthetic care product' }).first()).toBeVisible();
});

test('a missing category is created from the product editor and bulk placement stays inside its section', async ({ page }) => {
  test.setTimeout(120000);
  await login(page);
  await page.goto(adminOrigin + `/admin/products/${productId}`);
  await streamSettled(page);
  const category = page.getByRole('combobox', { name: 'Category', exact: true });
  await category.click();
  await page.keyboard.type('Cough Syrups');
  await page.getByRole('button', { name: 'Add “Cough Syrups” as a new category…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a category' });
  // It starts from the product's own section, offering the typed name as a new subcategory there.
  await expect(dialog.getByLabel('Section', { exact: true })).toHaveValue('aaaaaaaaaaaaaaaaaaaaaaaa');
  await expect(dialog.getByLabel('New subcategory name', { exact: true })).toHaveValue('Cough Syrups');
  await dialog.getByLabel('Main category', { exact: true }).selectOption('new');
  await dialog.getByRole('button', { name: 'Add and select', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Choose a section');
  await dialog.getByLabel('New main category name', { exact: true }).fill('Medicines');
  await dialog.getByLabel('Section', { exact: true }).selectOption('new');
  await dialog.getByLabel('New section name', { exact: true }).fill('Cold and Flu');
  await dialog.getByLabel('Subcategory', { exact: true }).selectOption('new');
  await expect(dialog.getByLabel('New subcategory name', { exact: true })).toHaveValue('Cough Syrups');
  // Enter inside the dialog creates the category and never saves the product behind it.
  await dialog.getByLabel('New subcategory name', { exact: true }).press('Enter');
  await expect(dialog).toBeHidden();
  await expect(category).toContainText('Medicines › Cold and Flu › Cough Syrups');
  await expect(savedToast(page)).toHaveCount(0);
  await chooseBrand(page);
  await save(page);
  await page.reload();
  await expect(category).toContainText('Medicines › Cold and Flu › Cough Syrups');

  // Clearing the subcategory and filing it again from the list.
  await category.click();
  await page.keyboard.type('Cold and Flu (no subcategory)');
  await page.keyboard.press('Enter');
  await save(page);
  await page.goto(adminOrigin + '/admin/products');
  await streamSettled(page);
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Cold and Flu' });
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByLabel('Subcategory', { exact: true }).selectOption('none');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/subcategory=none/);
  await expect(page.getByRole('link', { name: 'Edit Synthetic care product', exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: /Select all/ }).check();
  await page.getByRole('button', { name: 'Set subcategory', exact: true }).click();
  const place = page.getByRole('dialog', { name: 'Set subcategory' });
  await place.getByLabel('Subcategory', { exact: true }).selectOption({ label: 'Cough Syrups' });
  await place.getByRole('button', { name: 'Move 1 product', exact: true }).click();
  await expect(page.getByText('1 product moved.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit Synthetic care product', exact: true })).toHaveCount(0);
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(adminOrigin + '/admin/categories');
    await noOverflow(page);
    await page.goto(adminOrigin + `/admin/products/${productId}`);
    await noOverflow(page);
  }
});

test('an administrator adds the starter categories in one go, and the offer ends there', async ({ page, context }) => {
  test.setTimeout(120000);
  await login(page);
  const headers = { origin: adminOrigin, 'x-csrf-protection': '1' };
  // One existing category the starter tree knows. Saving it also refreshes the website's shared category lists.
  expect((await page.request.put(adminOrigin + `/api/admin/category/${sectionId}`, { headers, data: { name: 'Hair Care' } })).status()).toBe(200);
  const shop = await context.newPage();
  await shop.addInitScript(() => localStorage.setItem('almina.delivery-skip.v1', String(Date.now())));
  await shop.goto(adminShopOrigin + '/categories');
  await expect(shop.getByRole('navigation', { name: 'Main categories' })).toHaveCount(0);

  await page.goto(adminOrigin + '/admin/categories');
  await streamSettled(page);
  const offer = page.getByRole('button', { name: 'Add starter categories', exact: true });
  await offer.click();
  const dialog = page.getByRole('dialog', { name: 'Add starter categories' });
  const adding = dialog.getByRole('list', { name: 'Main categories to add' });
  await expect(adding).toContainText('Beauty Care');
  await expect(adding).toContainText('moves 1 existing section into it');
  await expect(dialog.getByRole('list', { name: 'Left as it is in Beauty Care' })).toContainText('no category has this name');
  // Looking changes nothing.
  await expect(page.getByRole('heading', { name: 'Beauty Care', exact: true })).toHaveCount(0);
  await accessible(page, '[role="dialog"]');
  await page.setViewportSize({ width: 360, height: 800 });
  await noOverflow(page);
  await dialog.getByRole('button', { name: 'Add categories', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 60000 });
  await expect(page.getByText('Starter categories added', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Beauty Care', exact: true }).getByRole('group', { name: 'Hair Care', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sports Nutrition', exact: true }).getByRole('group', { name: 'Proteins', exact: true })).toBeVisible();
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Beauty Care', exact: true })).toBeVisible();
  await expect(offer).toHaveCount(0);
  await noOverflow(page);
  // The shop follows at once.
  await shop.reload();
  await expect(shop.getByRole('navigation', { name: 'Main categories' }).getByRole('link', { name: 'Beauty Care' })).toBeVisible();

  // Only administrators: signed out, the address answers nothing.
  await context.clearCookies();
  expect((await page.request.get(adminOrigin + '/api/admin/taxonomy/starter')).status()).toBe(401);
  expect((await page.request.post(adminOrigin + '/api/admin/taxonomy/starter', { headers, data: {} })).status()).toBe(401);
});
