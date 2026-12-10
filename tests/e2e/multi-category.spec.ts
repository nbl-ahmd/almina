import type { Page } from '@playwright/test';
import { test, expect, reset, login, adminOrigin, adminShopOrigin, productId, saveProductButton, savedToast, chooseBrand, streamSettled } from './fixtures';

test.beforeEach(async ({ request }) => { await reset(request); });
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const headers = { origin: adminOrigin, 'x-csrf-protection': '1' };
async function create(page: Page, path: string, data: Record<string, unknown>) {
  const response = await page.request.post(adminOrigin + `/api/admin/taxonomy/${path}`, { headers, data });
  expect(response.status(), path).toBe(201);
  return ((await response.json()) as { _id: string })._id;
}

test('staff list one product in several categories, and every one of those pages shows it once', async ({ page, context }) => {
  test.setTimeout(150000);
  await login(page);
  const medicines = await create(page, 'main-categories', { name: 'Medicines' });
  const supplements = await create(page, 'main-categories', { name: 'Supplements', nameAr: 'المكملات' });
  const self = await create(page, 'sections', { name: 'Self medication', mainCategory: medicines });
  const minerals = await create(page, 'sections', { name: 'Minerals', mainCategory: supplements });
  const fever = await create(page, 'subcategories', { category: self, name: 'Fever' });
  const cold = await create(page, 'subcategories', { category: self, name: 'Cold and flu' });
  const magnesium = await create(page, 'subcategories', { category: minerals, name: 'Magnesium', nameAr: 'المغنيسيوم' });

  await page.goto(adminOrigin + `/admin/products/${productId}`);
  await streamSettled(page);
  const main = page.getByRole('combobox', { name: 'Category', exact: true });
  await main.click();
  await page.keyboard.type('medicines fever');
  await page.keyboard.press('Enter');
  await expect(main).toContainText('Medicines › Self medication › Fever');
  await page.getByRole('button', { name: 'Choose categories', exact: true }).click();
  const tree = page.getByRole('dialog', { name: 'Also list in' });
  // The main place is shown ticked and cannot be unticked here.
  await expect(tree.getByRole('checkbox', { name: /Fever/ })).toBeDisabled();
  await tree.getByLabel('Search categories', { exact: true }).fill('cold');
  await tree.getByRole('checkbox', { name: 'Cold and flu' }).check();
  await tree.getByLabel('Search categories', { exact: true }).fill('magnesium');
  await tree.getByRole('checkbox', { name: 'Magnesium' }).check();
  await tree.getByRole('button', { name: 'Done · 2 selected', exact: true }).click();
  const chips = page.getByRole('list', { name: 'Also listed in' });
  await expect(chips.getByRole('listitem')).toHaveText(['Medicines › Self medication › Cold and flu', 'Supplements › Minerals › Magnesium']);
  await chooseBrand(page);
  await saveProductButton(page).click();
  await expect(savedToast(page)).toBeVisible();
  await page.reload();
  await streamSettled(page);
  await expect(page.getByRole('list', { name: 'Also listed in' }).getByRole('listitem')).toHaveCount(2);
  for (const width of [360, 768]) { await page.setViewportSize({ width, height: 900 }); await streamSettled(page); await noOverflow(page); await page.getByRole('list', { name: 'Also listed in' }).scrollIntoViewIfNeeded(); await page.screenshot({ path: `.verification-results/multi-category-editor-${width}.png` }); }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: '.verification-results/multi-category-editor-1280.png', fullPage: true });

  // A removable chip: removing one and saving lists it in one place fewer.
  await page.getByRole('button', { name: 'Remove Supplements › Minerals › Magnesium', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Also listed in' }).getByRole('listitem')).toHaveCount(1);
  await saveProductButton(page).click();
  await expect(savedToast(page)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Also listed in' }).getByRole('listitem')).toHaveCount(1);

  await page.goto(adminOrigin + '/admin/products');
  await streamSettled(page);
  await expect(page.getByText('+1 more', { exact: false }).first()).toBeVisible();
  await page.getByRole('checkbox', { name: /Select all/ }).check();
  await page.getByRole('button', { name: 'Also list in', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Also list in' });
  await dialog.getByRole('combobox', { name: 'Category', exact: true }).click();
  await page.keyboard.type('supplements magnesium');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: /^List \d+ products?$/ }).click();
  await expect(page.getByText(/^\d+ products? listed\./)).toBeVisible();
  await expect(page.getByText('+2 more', { exact: false }).first()).toBeVisible();
  // On a phone the list fits (the wide table on tablets is not part of this change).
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto(adminOrigin + '/admin/products');
  await streamSettled(page);
  await noOverflow(page);
  await page.screenshot({ path: '.verification-results/multi-category-list-360.png' });

  // The shop: each page lists it once, and the product keeps its own address.
  const shop = await context.newPage();
  await shop.addInitScript(() => localStorage.setItem('almina.delivery-skip.v1', String(Date.now())));
  const listed = async (id: string) => {
    await shop.goto(adminShopOrigin + `/categories/place--${id}`);
    await expect(shop.getByRole('link', { name: /Synthetic care product/ }).first()).toBeVisible();
    // A card links to the product from its picture and its name: one product means one address.
    return new Set(await shop.locator('a[href*="/products/"]').evaluateAll(links => links.map(link => link.getAttribute('href'))));
  };
  const addresses = new Set<string | null>();
  for (const id of [fever, cold, magnesium, self, minerals, medicines, supplements]) {
    const found = await listed(id);
    expect(found.size, id).toBe(1);
    found.forEach(address => addresses.add(address));
  }
  expect(addresses.size, 'one address, whichever page').toBe(1);
  // The card names every place, main one first, as small links that swipe sideways when they overflow.
  await listed(magnesium);
  const places = shop.getByRole('list', { name: 'Listed in' }).first();
  await expect(places.getByRole('link')).toHaveText(['Fever', 'Cold and flu', 'Magnesium']);
  await expect(places.getByRole('link', { name: 'Magnesium' })).toHaveAttribute('href', new RegExp(`${magnesium}$`));
  // An offer: the former price is struck through and the price paid is coloured.
  const price = shop.locator('.product-card .product-price').first();
  expect(await price.locator('del .currency-visual').evaluate(amount => getComputedStyle(amount, '::after').borderTopStyle)).toBe('solid');
  expect(await price.locator('> span').first().evaluate(span => getComputedStyle(span).color)).not.toBe(await price.locator('del').evaluate(del => getComputedStyle(del).color));
  await shop.setViewportSize({ width: 360, height: 800 });
  await listed(magnesium);
  await shop.getByRole('list', { name: 'Listed in' }).first().scrollIntoViewIfNeeded();
  await shop.screenshot({ path: '.verification-results/multi-category-card-360.png' });
  await noOverflow(shop);
});
