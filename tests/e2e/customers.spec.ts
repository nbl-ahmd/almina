import { test, expect, reset, login, fillDetails, customer, productId, checkoutOrigin, commerceOrigin, adminOrigin } from './fixtures';

test('the owner sees who signed in, what they bought, and where an order came from', async ({ page, request }) => {
  await reset(request);
  await page.setViewportSize({ width: 390, height: 844 });
  let deliveredCode = '';
  await page.route('**/api/customer/options', route => route.fulfill({ json: { data: { googleClientId: null, emailEnabled: true } } }));
  await page.route('**/api/customer/email', async route => {
    const value = await (await request.post(commerceOrigin+'/__fixture/customer-challenge')).json(); deliveredCode = value.code;
    await route.fulfill({ json: { data: { challenge: value.challenge } } });
  });
  await page.goto(checkoutOrigin+'/cart');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])), productId);
  await page.goto(checkoutOrigin+'/account?checkout=1');
  await page.getByLabel('Email address', { exact: true }).fill('shopper@example.invalid');
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  await expect(page.getByLabel('Six-digit code', { exact: true })).toBeVisible();
  await page.getByLabel('Six-digit code', { exact: true }).fill(deliveredCode);
  await page.getByRole('button', { name: 'Verify & sign in', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Synthetic Shopper');
  await page.getByLabel('Mobile number', { exact: true }).fill('0501234567');
  await page.getByRole('button', { name: 'Save and continue', exact: true }).click();
  await expect(page).toHaveURL(checkoutOrigin+'/checkout');
  const { emirate, city, address, buildingname } = customer;
  await fillDetails(page, { emirate, city, address, buildingname });
  await page.getByRole('button', { name: /^(Review order|Continue to payment)$/ }).click();
  await page.getByRole('button', { name: 'Place order — AED 40.00' }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  await page.getByRole('link', { name: 'Customers', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Customers', exact: true, level: 1 })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'shopper@example.invalid' });
  await expect(row).toContainText('Synthetic Shopper');
  await expect(row).toContainText('With an email code');
  await expect(row).toContainText('AED 40.00');
  await expect(row).toContainText('From: Not recorded');
  await page.screenshot({ path: test.info().outputPath('customers-desktop.png'), fullPage: true });
  await page.getByRole('link', { name: 'Signed in, never ordered' }).click();
  await expect(page.getByText('No customer matches')).toBeVisible();
  await page.goto(adminOrigin+'/admin/customers?q=shopper');
  await expect(row).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: test.info().outputPath('customers-phone.png'), fullPage: true });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(adminOrigin+'/admin/orders');
  await page.getByRole('link', { name: /^Open order OD/ }).first().click();
  await expect(page.getByText('Where this order came from:')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('order-source.png') });
});

test('branch and catalogue staff cannot read the customer list', async ({ page, request }) => {
  await reset(request);
  await login(page, 'synthetic-staff', 'orders').catch(() => undefined);
  const cookie = (await page.context().cookies(adminOrigin)).map(value => value.name+'='+value.value).join('; ');
  expect((await request.get(commerceOrigin+'/api/v1/admin/customers')).status()).toBe(401);
  expect((await request.get(commerceOrigin+'/api/v1/admin/customers', { headers: { cookie } })).status()).toBe(403);
});
