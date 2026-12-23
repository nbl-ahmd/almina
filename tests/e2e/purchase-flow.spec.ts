import type { Page } from '@playwright/test';
import { test, expect, checkoutOrigin, adminShopOrigin, productId, reset, customer, dropPin, state } from './fixtures';

test.beforeEach(async ({ request }) => { await reset(request); });
const cart = `${checkoutOrigin}/cart`;
const seed = (page: Page, quantity: number) => page.evaluate(([id, count]) => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: count }])), [productId, quantity] as const);

test('removing a cart item is immediate and can be undone', async ({ page }) => {
  await page.goto(cart); await seed(page, 2); await page.reload();
  await expect(page.locator('.quantity')).toHaveText('2');
  await page.getByRole('button', { name: /^Remove .* from cart$/ }).click();
  await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.quantity')).toHaveText('2');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('almina.cart.v1')!))).toEqual([{ id: productId, quantity: 2 }]);
});

test('a line above the stock blocks checkout and offers a one-tap fix', async ({ page, request }) => {
  const stock = (await state(request)).stock as number;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(cart); await seed(page, stock + 5); await page.reload();
  await expect(page.getByText(`Only ${stock} left`, { exact: true })).toBeVisible();
  const proceed = page.locator('.cart-mobile-bar a');
  await expect(proceed).toHaveAttribute('aria-disabled', 'true');
  await page.locator('.cart-mobile-bar').evaluate(bar => Promise.all(bar.getAnimations().map(animation => animation.finished)));
  // Marked unavailable, but a tap still answers: it takes the shopper to the fix.
  await proceed.click({ force: true });
  await expect(page).toHaveURL(cart);
  const fix = page.getByRole('button', { name: `Change to ${stock}`, exact: true });
  await expect(fix).toBeFocused(); await fix.click();
  await expect(page.locator('.quantity')).toHaveText(String(stock));
  await expect(proceed).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('button', { name: /^Increase .* quantity$/ })).toBeDisabled();
});

test('signing in from checkout keeps completed delivery details', async ({ page }) => {
  await page.goto(cart); await seed(page, 1); await page.goto(checkoutOrigin + '/checkout');
  for (const name of ['city', 'address', 'buildingname', 'name', 'email'] as const) await page.locator(`[name="${name}"]`).fill(customer[name]);
  await page.locator('[data-phone-for="mobile"]').fill(customer.mobile);
  await dropPin(page);
  await page.locator('.checkout-signin').getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/account\?checkout=1$/);
  await page.getByRole('link', { name: 'Back to checkout' }).click();
  await expect(page.locator('[name="address"]')).toHaveValue(customer.address);
  await expect(page.locator('[name="buildingname"]')).toHaveValue(customer.buildingname);
});

test('a signed-in shopper without a saved name or mobile types them in checkout, with no detour', async ({ page, context }) => {
  await page.goto(cart); await seed(page, 1);
  await context.addCookies([{ name: 'almina_customer', value: 'synthetic', url: checkoutOrigin }]);
  await page.route('**/api/customer/**', route => { const action = new URL(route.request().url()).pathname.split('/').at(-1); return route.fulfill({ json: { data: action === 'me' ? { id: 'c', email: 'shopper@example.invalid' } : [] } }); });
  await page.goto(checkoutOrigin + '/checkout');
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('shopper@example.invalid');
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(checkoutOrigin + '/checkout');
});

test('an unreadable review answer is reported as our problem, not as wrong details', async ({ page }) => {
  await page.goto(cart); await seed(page, 1); await page.goto(checkoutOrigin + '/checkout');
  for (const name of ['city', 'address', 'buildingname', 'name', 'email'] as const) await page.locator(`[name="${name}"]`).fill(customer[name]);
  await page.locator('[data-phone-for="mobile"]').fill(customer.mobile); await dropPin(page);
  await page.route('**/api/checkout/quote', route => route.fulfill({ json: { unexpected: true } }));
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await expect(page.getByText('We could not check your order just now.', { exact: false })).toBeVisible();
});

test('address book opens the form on request and asks before removing', async ({ page, context }) => {
  const saved = { id: 'a1', label: 'Home', name: 'Synthetic Shopper', mobile: '+971501234567', emirate: 'Al Dhafra', city: 'City A', address: 'Street 1', buildingname: 'Villa 1', flatno: '', note: '', maplink: '', isDefault: true, createdAt: '2026-10-20T00:00:00.000Z' };
  let rows = [saved]; const sent: unknown[] = [];
  await context.addCookies([{ name: 'almina_customer', value: 'synthetic', url: adminShopOrigin }]);
  await page.route('**/api/customer/**', route => {
    const action = new URL(route.request().url()).pathname.split('/').at(-1);
    if (action === 'me') return route.fulfill({ json: { data: { id: 'c', email: 'shopper@example.invalid', name: 'Synthetic Shopper', mobile: '+971501234567' } } });
    if (action === 'addresses' && route.request().method() === 'POST') { const body = route.request().postDataJSON(); sent.push(body); if (body.operation === 'delete') rows = []; }
    return route.fulfill({ json: { data: action === 'addresses' ? rows : action === 'saved' ? { ids: [] } : [] } });
  });
  await page.goto(adminShopOrigin + '/account');
  await expect(page.getByLabel('Street address', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit: Home', exact: true }).click();
  // An emirate outside today's list is kept, never silently replaced.
  await expect(page.getByLabel('Emirate', { exact: true })).toHaveValue('Al Dhafra');
  // A refused save explains itself inside the form, next to the button.
  await page.route('**/api/customer/addresses', route => route.request().method() === 'POST' ? route.fulfill({ status: 503, json: {} }) : route.fallback(), { times: 1 });
  await page.getByRole('button', { name: 'Save address', exact: true }).click();
  await expect(page.locator('.address-form').getByRole('alert')).toHaveText('Unable to update saved addresses. Please try again.');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Remove: Home', exact: true }).click();
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'Keep it', exact: true }).click();
  await page.getByRole('button', { name: 'Remove: Home', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, remove', exact: true }).click();
  await expect(page.getByText('Address removed.', { exact: true })).toBeVisible();
  expect(sent).toEqual([{ operation: 'delete', addressId: 'a1' }]);
});

test('buy again adds what is in stock with one check and names what is not', async ({ page, context }) => {
  const gone = 'f'.repeat(24);
  await context.addCookies([{ name: 'almina_customer', value: 'synthetic', url: checkoutOrigin }]);
  const line = (id: string, name: string) => ({ productId: id, name, quantity: 1, lineTotalMinor: 1000 });
  await page.route('**/api/customer/**', route => {
    const action = new URL(route.request().url()).pathname.split('/').at(-1);
    if (action === 'me') return route.fulfill({ json: { data: { id: 'c', email: 'shopper@example.invalid', name: 'Synthetic Shopper', mobile: '+971501234567' } } });
    return route.fulfill({ json: { data: action === 'orders' ? [{ orderId: 'OD-1', status: 'dispatched', createdAt: '2026-10-20T00:00:00.000Z', reviews: [], totals: { totalMinor: 2000, lines: [line(productId, 'Daily Care'), line(gone, 'Old Serum')] } }] : action === 'saved' ? { ids: [] } : [] } });
  });
  await page.goto(checkoutOrigin + '/account/orders');
  await page.getByRole('button', { name: 'Buy again', exact: true }).click();
  await expect(page.getByText('Not available now: Old Serum.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('almina.cart.v1')!))).toEqual([{ id: productId, quantity: 1 }]);
});
