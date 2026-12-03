import { test, expect, reset } from './fixtures';

test.beforeEach(async ({ request }) => { await reset(request); });

test('desktop shows the cart as a side card that folds into a tab and remembers it; phones keep the basket bar', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/products');
  const card = page.getByRole('complementary', { name: 'Your cart' });
  await expect(card).toHaveCount(0);
  await page.locator('.product-card .add-to-cart').first().click();
  await expect(card).toBeVisible();
  await expect(card).toContainText('1 item');
  await expect(card.getByRole('link', { name: 'Daily Care' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'View cart' })).toHaveAttribute('href', '/cart');
  await expect(page.locator('.qc-cart-bar')).toBeHidden();

  await card.getByRole('button', { name: 'Minimise cart', exact: true }).click();
  await expect(card).toBeHidden();
  const tab = page.getByRole('button', { name: 'Your cart: 1 item', exact: true });
  await expect(tab).toBeFocused();
  await page.reload();
  await expect(tab).toBeVisible();
  await expect(card).toBeHidden();
  await tab.click();
  await expect(card).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card).toBeHidden();
  await expect(page.locator('.qc-cart-bar')).toBeVisible();
});
