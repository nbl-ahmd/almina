import { test, expect, reset, login, checkoutOrigin, commerceOrigin, adminOrigin, productId, state, customer } from './fixtures';

test('admin configures a coupon, a guest signs in to use it in cart and checkout, and the order records it', async ({ page, request }) => {
  await reset(request);
  expect((await request.post(commerceOrigin+'/__fixture/marketing-product')).ok()).toBeTruthy();
  await login(page);
  await page.goto(adminOrigin+'/admin/growth');
  await page.getByRole('tab', { name: 'Coupons' }).click();
  await page.getByLabel('Code', { exact: true }).fill('test10');
  await page.getByLabel('Discount (%)', { exact: true }).fill('10');
  await page.getByLabel('Minimum eligible spend (AED)').fill('30');
  await page.getByLabel('Total usage limit').fill('1');
  await page.getByLabel('Enable coupon').check();
  // New coupons skip offer items and allow one use per customer; the summary says so before saving.
  await expect(page.getByLabel('Don’t apply to products already on offer')).toBeChecked();
  await expect(page.getByLabel('Uses per customer')).toHaveValue('1');
  const summary = page.getByRole('group', { name: 'Summary' });
  await expect(summary).toContainText('10% off');
  await expect(summary).toContainText('Not on products already on offer');
  await expect(summary).toContainText('signed-in retail customers');
  await page.getByLabel('Selected categories').check();
  await page.getByRole('button', { name: 'Save coupon' }).click();
  await expect(page.getByText('Choose at least one category, or apply the coupon to all products.').first()).toBeVisible();
  const picker = page.getByRole('group', { name: 'Included categories' });
  await picker.getByRole('checkbox').first().check();
  await expect(picker.getByRole('list', { name: 'Included categories: selected' })).toBeVisible();
  await expect(page.getByText('Choose at least one category, or apply the coupon to all products.')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('admin-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: test.info().outputPath('admin-phone.png'), fullPage: true });
  for (const width of [768, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: test.info().outputPath(`admin-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel('All eligible products').check();
  // The fixture product is on offer, so this coupon has to include offer items to apply to it.
  await page.getByLabel('Don’t apply to products already on offer').uncheck();
  await page.getByRole('button', { name: 'Save coupon' }).click();
  await expect(page.getByText('Saved TEST10.')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(checkoutOrigin+'/cart');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 1 }])), productId);
  await page.reload();
  const code = page.getByLabel('Coupon code', { exact: true });
  // A guest's code is kept but not checked, and signing in is offered.
  await code.fill('TEST10');
  await code.press('Enter');
  await expect(page.getByText('Not applied yet')).toBeVisible();
  await expect(page.getByText('Estimated coupon savings')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('cart-guest-phone.png'), fullPage: true });
  await page.context().addCookies([{ name: 'almina_lang', value: 'ar', url: checkoutOrigin }]);
  await page.setViewportSize({ width: 360, height: 790 });
  await page.reload();
  await expect(page.getByRole('link', { name: 'سجّل الدخول لاستخدام الرمز' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: test.info().outputPath('cart-guest-arabic.png'), fullPage: true });
  await page.context().addCookies([{ name: 'almina_lang', value: 'en', url: checkoutOrigin }]);
  await page.setViewportSize({ width: 390, height: 844 });

  // Typed delivery details, the cart and the code survive signing in from checkout.
  await page.goto(checkoutOrigin+'/checkout?guest=1');
  for (const [name, value] of Object.entries(customer)) {
    if (name === 'payment') continue;
    const field = page.locator(`[name="${name}"]`);
    if (name === 'emirate') await field.selectOption(value);
    else await field.fill(value);
  }
  let deliveredCode = '';
  await page.route('**/api/customer/options', route => route.fulfill({ json: { data: { googleClientId: null, emailEnabled: true } } }));
  await page.route('**/api/customer/email', async route => {
    const value = await (await request.post(commerceOrigin+'/__fixture/customer-challenge')).json(); deliveredCode = value.code;
    await route.fulfill({ json: { data: { challenge: value.challenge } } });
  });
  await page.screenshot({ path: test.info().outputPath('checkout-guest-phone.png'), fullPage: true });
  for (const [width, name] of [[768, 'tablet'], [360, 'small']] as const) {
    await page.context().addCookies([{ name: 'almina_lang', value: width === 360 ? 'ar' : 'en', url: checkoutOrigin }]);
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await expect(page.getByRole('link', { name: width === 360 ? 'سجّل الدخول لاستخدام الرمز' : 'Sign in to use your code' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: test.info().outputPath(`checkout-guest-${name}.png`), fullPage: true });
  }
  await page.context().addCookies([{ name: 'almina_lang', value: 'en', url: checkoutOrigin }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  for (const [name, value] of Object.entries(customer)) {
    if (name === 'payment') continue;
    const field = page.locator(`[name="${name}"]`);
    if (name === 'emirate') await field.selectOption(value);
    else await field.fill(value);
  }
  await page.getByRole('link', { name: 'Sign in to use your code' }).click();
  await page.getByLabel('Email address', { exact: true }).fill('shopper@example.invalid');
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  await expect(page.getByLabel('Six-digit code', { exact: true })).toBeVisible();
  await page.getByLabel('Six-digit code', { exact: true }).fill(deliveredCode);
  await page.getByRole('button', { name: 'Verify & sign in', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Synthetic Shopper');
  await page.getByLabel('Mobile number', { exact: true }).fill('0501234567');
  await page.getByRole('button', { name: 'Save and continue', exact: true }).click();
  await expect(page).toHaveURL(checkoutOrigin+'/checkout');
  await expect(page.locator('[name="address"]')).toHaveValue(customer.address);
  // The order belongs to the account, so its email replaces the one typed as a guest.
  await expect(page.locator('[name="email"]')).toHaveValue('shopper@example.invalid');

  await page.goto(checkoutOrigin+'/cart');
  await expect(page.getByRole('alert').filter({ hasText: 'minimum spend' })).toBeVisible();
  await page.getByRole('button', { name: /Increase .* quantity/ }).click();
  await expect(page.getByRole('status', { name: /Quantity .*: 2/ })).toBeVisible();
  await expect(page.getByText('Estimated coupon savings')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Estimated coupon savings' })).toContainText('4.00');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Remove coupon' })).toBeVisible();

  await page.setViewportSize({ width: 360, height: 790 });
  await page.context().addCookies([{ name: 'almina_lang', value: 'ar', url: checkoutOrigin }]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'إزالة الرمز' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.context().addCookies([{ name: 'almina_lang', value: 'en', url: checkoutOrigin }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(checkoutOrigin+'/checkout');
  for (const [name, value] of Object.entries(customer)) {
    if (name === 'payment' || name === 'name' || name === 'mobile' || name === 'email') continue;
    const field = page.locator(`[name="${name}"]`);
    if (name === 'emirate') await field.selectOption(value);
    else await field.fill(value);
  }
  await page.getByRole('button', { name: /^(Review order|Continue to payment)$/ }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 36.00' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove coupon' }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00' })).toBeVisible();
  await code.fill('TEST10');
  await code.press('Enter');
  await page.getByRole('button', { name: 'Place order — AED 36.00' }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  await expect(page.locator('dt').filter({ hasText: 'Coupon discount' })).toContainText('TEST10');
  // The only use is spent, so the code now reads as unavailable.
  await page.goto(checkoutOrigin+'/cart');
  await page.evaluate(id => { localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])); sessionStorage.removeItem('almina.checkout.coupon.v1'); }, productId);
  await page.reload();
  await code.fill('TEST10');
  await code.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'This coupon is unavailable' })).toBeVisible();
  // A refused code is not sent again when the basket changes, which would use up the shopper's attempts.
  let previews = 0;
  page.on('request', sent => { if (sent.url().includes('coupon-preview')) previews++; });
  await page.getByRole('button', { name: /^Decrease .* quantity$/ }).click();
  await page.waitForTimeout(1000);
  expect(previews).toBe(0);
  await expect(page.getByRole('alert').filter({ hasText: 'This coupon is unavailable' })).toBeVisible();

  const result = await state(request);
  expect(result.orders[0]?.totals).toMatchObject({ coupon: { code: 'TEST10', discountMinor: 400 }, totalMinor: 3600 });
  await page.goto(adminOrigin+'/admin/growth');
  await page.getByRole('tab', { name: 'Coupons' }).click();
  await expect(page.getByRole('button', { name: /TEST10.*Limit reached/ })).toBeVisible();
  // Deleting asks first; Cancel keeps the coupon.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /TEST10.*Limit reached/ }).click();
  await page.getByRole('button', { name: 'Delete coupon' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Orders already placed keep their discount');
  await page.screenshot({ path: test.info().outputPath('admin-delete.png') });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete coupon' }).click();
  await dialog.getByRole('button', { name: 'Delete coupon' }).click();
  await expect(page.getByText('Deleted TEST10.')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Coupons' }).click();
  await expect(page.getByText('No coupons yet.')).toBeVisible();
});

test('anonymous shoppers and staff cannot administer coupons', async ({ page, request }) => {
  await reset(request);
  const endpoint = commerceOrigin+'/api/v1/admin/growth/coupons';
  expect((await request.get(endpoint)).status()).toBe(401);
  await login(page, 'synthetic-staff');
  const cookie = (await page.context().cookies(adminOrigin)).map(value => value.name+'='+value.value).join('; ');
  expect((await request.get(endpoint, { headers: { cookie } })).status()).toBe(403);
  expect((await request.post(endpoint, { headers: { cookie, Origin: adminOrigin, 'X-CSRF-Protection': '1' }, data: {} })).status()).toBe(403);
});
