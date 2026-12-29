import { test, expect, reset, state, customer, productId, commerceOrigin, nextCheckoutPage, checkoutOrigin, dropPin, login, adminOrigin } from './fixtures';
import type { Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const localRequire = createRequire(process.cwd() + '/apps/web/package.json');
const axe = readFileSync(localRequire.resolve('axe-core/axe.min.js'), 'utf8');
const origin = checkoutOrigin;
const prepare = nextCheckoutPage;
const unpinned = (page: Parameters<typeof nextCheckoutPage>[0]) => nextCheckoutPage(page, { pin: false });
const review = (page: Parameters<typeof nextCheckoutPage>[0]) => page.getByRole('button', { name: 'Review order', exact: true }).click();
test.beforeEach(async ({ request }) => { await reset(request); });
for (const width of [360, 390, 768, 1280]) test(`Next checkout at ${width}px confirms current totals without overflow`, async ({ page, request }) => {
  await page.setViewportSize({ width, height: 900 });
  await prepare(page);
  await expect(page.getByRole('heading',{name:width<1024?'Review & payment':'Order summary',exact:true})).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(page.getByRole('group', { name: 'Contact and delivery details' })).toBeVisible();
  if(width===390||width===1280) await page.screenshot({path:`outputs/storefront-controls-2026-10-20/checkout-${width}.png`,fullPage:true});
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => {
    const audit = (window as unknown as { axe: { run: (node: Element) => Promise<{ violations: { id: string; nodes: {target: string[]; failureSummary: string}[] }[] }> } }).axe;
    return (await audit.run(document.body)).violations.map(violation => ({id:violation.id,nodes:violation.nodes.map(node=>({target:node.target,summary:node.failureSummary}))}));
  });
  expect(violations).toEqual([]);
  const submitted = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/checkout');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.evaluate(axe);
  const confirmationAudit = await page.evaluate(async () => (window as unknown as { axe: { run: (node: Element) => Promise<{ violations: { id: string }[] }> } }).axe.run(document.body));
  expect(confirmationAudit.violations.map(violation => violation.id)).toEqual([]);
  if (width === 390 || width === 1280) await page.screenshot({ path: `.verification-results/checkout-confirmation-${width}.png`, fullPage: true });
  const input = (await submitted).postDataJSON();
  expect(Object.keys(input).sort()).toEqual(['acceptedQuoteHash', 'customer', 'idempotencyKey', 'items']);
  expect(input.items).toEqual([{ productId, quantity: 2 }]);
  const result = await state(request);
  expect(result.orders).toHaveLength(1); expect(result.stock).toBe(2); expect(result.receipts).toBe(1);
  expect(result.orders[0]!.totals.totalMinor).toBe(4000);
});
test('checkout offers email and WhatsApp opt-ins unticked, and sends them only when ticked', async ({ page, request }) => {
  await prepare(page);
  const email = page.getByRole('checkbox', { name: 'Email me Al Mina Pharmacy deals', exact: true }), whatsapp = page.getByRole('checkbox', { name: 'WhatsApp me Al Mina Pharmacy deals', exact: true });
  await expect(email).not.toBeChecked(); await expect(whatsapp).not.toBeChecked();
  await expect(page.getByText('Coupon codes, price drops and restocks on WhatsApp to +971 50 123 4567.', { exact: false })).toBeVisible();
  await whatsapp.check();
  const submitted = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/checkout');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  expect((await submitted).postDataJSON().marketingConsent).toEqual({ email: false, whatsapp: true });
  expect((await state(request)).orders).toHaveLength(1);
});
test('Next checkout refuses changed prices and requires a fresh review', async ({ page, request }) => {
  await prepare(page);
  expect((await request.post(commerceOrigin + '/__fixture/price')).status()).toBe(204);
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Prices or delivery have changed');
  await expect(page.locator('main [role="alert"]')).toBeFocused();
  expect((await state(request)).orders).toHaveLength(0);
  expect((await state(request)).stock).toBe(4);
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 38.00', exact: true })).toBeVisible();
});
test('Next checkout reload retries the saved intent after the server has committed', async ({ page, request }) => {
  await prepare(page);
  await request.post(commerceOrigin + '/__fixture/delay');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect.poll(async () => (await state(request)).orders.length).toBe(1);
  const key = await page.evaluate(() => JSON.parse(sessionStorage.getItem('almina.checkout.pending.v1')!).idempotencyKey);
  await page.reload();
  // The pinned place shows instead of the location buttons, and cannot be changed while the order is pending.
  await expect(page.getByRole('button', { name: 'Change', exact: true }).first()).toBeDisabled();
  const submitted = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/checkout');
  await page.getByRole('button', { name: 'Retry pending order', exact: true }).click();
  expect((await submitted).postDataJSON().idempotencyKey).toBe(key);
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  const result = await state(request);
  expect(result.orders).toHaveLength(1); expect(result.stock).toBe(2); expect(result.receipts).toBe(1);
});
test('Next checkout gateway rejects cross-origin submissions and forged totals', async ({ request }) => {
  const input = { customer, items: [{ productId, quantity: 2 }] };
  expect((await request.post(origin + '/api/checkout/quote', { data: input, headers: { Origin: 'https://other.example', 'X-CSRF-Protection': '1' } })).status()).toBe(403);
  expect((await request.post(origin + '/api/checkout/quote', { data: { ...input, total: 1 }, headers: { Origin: origin, 'X-CSRF-Protection': '1' } })).status()).toBe(400);
  expect((await state(request)).orders).toHaveLength(0);
});
test('checkout adds an opt-in GPS pin, invalidates review and saves the pin with the order', async ({ page, context, request }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 10 });
  const response = await page.goto(origin + '/checkout?guest=1');
  expect(response!.headers()['permissions-policy']).toContain('geolocation=(self)');
  await unpinned(page);
  await expect(page.locator('input[name="maplink"]')).toHaveValue('');
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toHaveCount(0);
  await expect(page.locator('a[aria-label="Check delivery pin in Google Maps"]')).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=25.789%2C55.943');
  await expect(page.getByLabel('Street address', { exact: true })).toHaveValue('Synthetic street, Synthetic area, Ras Al Khaimah, United Arab Emirates');
  // Feedback sits right under the locate card, so it is seen without scrolling, and it reads as a success.
  await expect(page.locator('.checkout-location-status')).toHaveAttribute('data-tone', /success|warning/);
  await expect(page.getByLabel('City / area', { exact: true })).toHaveValue('Synthetic area');
  await expect(page.locator('select[name="emirate"]')).toHaveValue('Ras al-Khaimah');
  await page.screenshot({ path: '.verification-results/checkout-autofill.jpg', fullPage: true });
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  const submitted = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/checkout');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  expect((await submitted).postDataJSON().customer.maplink).toBe('https://www.google.com/maps/search/?api=1&query=25.789%2C55.943');
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  const result = await state(request);
  expect(result.orders).toHaveLength(1);
  expect(result.stock).toBe(2);
  const stored = result.orders[0] as unknown as { customer: { maplink: string; address: string; city: string; emirate: string } };
  expect(stored.customer.maplink).toBe('https://www.google.com/maps/search/?api=1&query=25.789%2C55.943');
  expect(stored.customer.address).toBe('Synthetic street, Synthetic area, Ras Al Khaimah, United Arab Emirates');
  expect(stored.customer.city).toBe('Synthetic area');
  expect(stored.customer.emirate).toBe('Ras al-Khaimah');
});
test('removing the delivery pin requires a new review', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 300 });
  await unpinned(page);
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByText('GPS accuracy is low', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change', exact: true }).first().click();
  const dialog=page.getByRole('dialog',{name:'Where are we delivering?'});
  await dialog.getByLabel('Delivery city / area',{exact:true}).fill('New area');
  await dialog.getByRole('button',{name:'Save delivery area',exact:true}).click();
  await expect(page.locator('input[name="maplink"]')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toHaveCount(0);
});
for (const code of [1, 2, 3]) test(`GPS failure ${code} leaves the map picker available`, async ({ page }) => {
  await page.addInitScript(code => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition: (_success: unknown, failure: (error: { code: number }) => void) => failure({ code }),
    } });
  }, code);
  await unpinned(page);
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByText(code === 1 ? 'Location permission was denied.' : code === 3 ? 'Location timed out.' : 'Unable to find your location.', { exact: false })).toBeVisible();
  // The browser reports a refusal but the site is not blocked (permission state is not 'denied'), so the fix is to try again.
  if (code === 1) await expect(page.locator('.checkout-location-status')).toContainText('choose Allow when asked');
  await expect(page.locator('input[name="maplink"]')).toHaveValue('');
  await expect(page.locator('.qc-choices + .checkout-location-status')).toHaveAttribute('data-tone', 'error');
  // A failed try offers the one way round the pin: the pharmacy confirms the spot.
  await page.getByRole('button', { name: 'I can’t set my location', exact: true }).click();
  await expect(page.getByText('we’ll confirm the spot with you', { exact: false })).toBeVisible();
  await review(page);
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
});
test('GPS permission prompt timeout ignores late results and lets the customer review manually', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition: (success: (position: unknown) => void) => {
        (window as unknown as { lateGps: () => void }).lateGps = () => success({ coords: { latitude: 25.789, longitude: 55.943, accuracy: 10 } });
      },
    } });
  });
  await unpinned(page);
  await page.clock.install();
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Review order', exact: true })).toBeDisabled();
  await page.clock.runFor(21000);
  await expect(page.getByText('Location timed out.', { exact: false })).toBeVisible();
  // A failed try offers the one way round the pin: the pharmacy confirms the spot.
  await page.getByRole('button', { name: 'I can’t set my location', exact: true }).click();
  await expect(page.getByText('we’ll confirm the spot with you', { exact: false })).toBeVisible();
  await review(page);
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
  await page.evaluate(() => (window as unknown as { lateGps: () => void }).lateGps());
  await expect(page.locator('input[name="maplink"]')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
});
test('checkout works without browser geolocation support', async ({ page, request }) => {
  const response = await request.get(origin + '/products');
  expect(response.headers()['permissions-policy']).toContain('geolocation=(self)');
  const adminResponse = await request.get(origin + '/admin/login');
  expect(adminResponse.headers()['permissions-policy']).toContain('geolocation=()');
  await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', { value: undefined }));
  await unpinned(page);
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByText('Location is unavailable in this browser.', { exact: false })).toBeVisible();
  // A failed try offers the one way round the pin: the pharmacy confirms the spot.
  await page.getByRole('button', { name: 'I can’t set my location', exact: true }).click();
  await expect(page.getByText('we’ll confirm the spot with you', { exact: false })).toBeVisible();
  await review(page);
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
});
test('editing a detected delivery address clears its pin and requires review', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 10 });
  await unpinned(page);
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByLabel('City / area', { exact: true })).toHaveValue('Synthetic area');
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change', exact: true }).first().click();
  const dialog=page.getByRole('dialog',{name:'Where are we delivering?'});
  await dialog.getByLabel('Delivery city / area',{exact:true}).fill('Corrected area');
  await dialog.getByRole('button',{name:'Save delivery area',exact:true}).click();
  await page.getByLabel('Street address', { exact: true }).fill('Corrected delivery street');
  await expect(page.locator('input[name="maplink"]')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toHaveCount(0);
});
for (const [status, code] of [[422, 'LOCATION_OUTSIDE_UAE'], [503, 'SERVICE_UNAVAILABLE'], [429, 'RATE_LIMITED'], [502, 'LOCATION_NOT_FOUND']] as const) test(`address lookup ${code} preserves manual details`, async ({ page, context }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 10 });
  await page.route('**/api/checkout/location', route => route.fulfill({ status, json: { error: { code } } }));
  await unpinned(page);
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByText(code === 'LOCATION_OUTSIDE_UAE' ? 'We deliver only within the UAE.' : code === 'RATE_LIMITED' ? 'address lookup is busy.' : 'we could not fill in the address.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Street address', { exact: true })).toHaveValue(customer.address);
  await expect(page.getByLabel('City / area', { exact: true })).toHaveValue(customer.city);
  const outside = code === 'LOCATION_OUTSIDE_UAE';
  await expect(page.locator('input[name="maplink"]')).toHaveValue(outside ? '' : /query=25\.789%2C55\.943/);
  if (outside) await dropPin(page);
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
});
test('location gateway rejects cross-origin, GET and invalid coordinates', async ({ request }) => {
  const headers = { Origin: origin, 'X-CSRF-Protection': '1' };
  expect((await request.post(origin + '/api/checkout/location', { headers: { ...headers, Origin: 'https://other.example.invalid' }, data: { latitude: 25, longitude: 55 } })).status()).toBe(403);
  expect((await request.post(origin + '/api/checkout/location', { headers, data: { latitude: 91, longitude: 55 } })).status()).toBe(400);
  expect((await request.get(origin + '/api/checkout/location')).status()).toBe(405);
});

test('header delivery selector saves an area, persists on reload and prefills checkout', async ({ page }) => {
  await page.goto(origin + '/');
  await expect(page.getByRole('complementary', { name: 'Choose your delivery area' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Deliver to/  }).click();
  const dialog = page.getByRole('dialog', { name: 'Where are we delivering?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Delivery emirate', exact: true }).selectOption('Dubai');
  await dialog.getByLabel('Delivery city / area', { exact: true }).fill('Al Barsha');
  await dialog.getByRole('button', { name: 'Save delivery area' }).click();
  await expect(dialog).not.toBeVisible();
  // Talabat header: "Deliver to" above the area name; the emirate stays in the tooltip.
  await expect(page.getByRole('button', { name: /^Deliver to/  })).toContainText('Deliver toAl Barsha');
  await page.reload();
  await expect(page.getByRole('button', { name: /^Deliver to/  })).toContainText('Deliver toAl Barsha');
  await expect(page.getByRole('complementary', { name: 'Choose your delivery area' })).toHaveCount(0);
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{id,quantity:1} ])), productId);
  await page.goto(origin + '/checkout?guest=1');
  await expect(page.getByLabel('City / area', { exact: true })).toHaveValue('Al Barsha');
  await expect(page.locator('select[name="emirate"]')).toHaveValue('Dubai');
  await expect(page.getByLabel('Street address', { exact: true })).toHaveValue('');
  await expect(page.locator('input[name="maplink"]')).toHaveValue('');
});

test('delivery area GPS denial explains how to fix it, allows manual selection and Escape returns focus', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (_success: unknown, fail: (error: { code: number }) => void) => fail({ code: 1 }) } }));
  await page.goto(origin + '/');
  const trigger = page.getByRole('button', { name: /^Deliver to/  });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Where are we delivering?' });
  await dialog.getByRole('button', { name: 'Use current location', exact: true }).click();
  // Not just "denied": the customer is told what to change, and the manual way stays available.
  // A refusal while the site is not blocked reads as "not shared" with how to share it, not as a block that is not there.
  await expect(dialog.getByRole('alert')).toContainText('Your browser didn’t share your location');
  await expect(dialog.getByRole('alert')).toContainText('choose Allow when asked');
  await expect(dialog.getByLabel('Delivery city / area', { exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('storefront location uses consented GPS, shows the pin map, and saves the confirmed spot on this device only', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 10 });
  const response = await page.goto(origin + '/');
  expect(response!.headers()['permissions-policy']).toContain('geolocation=(self)');
  await page.getByRole('button', { name: /^Deliver to/  }).click();
  const dialog = page.getByRole('dialog', { name: 'Where are we delivering?' });
  await dialog.getByRole('button', { name: 'Use current location', exact: true }).click();
  // The pin map opens on the customer's position and reads the address under the pin.
  const map = page.getByRole('dialog', { name: 'Confirm delivery location' });
  await expect(map).toBeVisible();
  await expect(map.getByRole('application')).toBeVisible();
  await expect(map.getByRole('status')).toContainText('Synthetic area');
  await map.getByRole('button', { name: 'Confirm location', exact: true }).click();
  // Second step: label and door details, all optional.
  const details = page.getByRole('dialog', { name: 'Add address details' });
  await expect(details).toBeVisible();
  await details.getByRole('radio', { name: 'Work' }).click();
  await details.getByLabel('Building or villa').fill('Tower 9');
  await details.getByLabel('Flat / floor').fill('Flat 12');
  await details.getByRole('button', { name: 'Save address', exact: true }).click();
  await expect(details).not.toBeVisible();
  await expect(page.getByRole('button', { name: /^Deliver to/  })).toContainText('Synthetic area');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('almina.delivery-area.v1')!))).toEqual({ city: 'Synthetic area', emirate: 'Ras al-Khaimah' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('almina.delivery-point.v1')!));
  expect(saved.city).toBe('Synthetic area');
  expect(saved).toMatchObject({ label: 'Work', building: 'Tower 9', flat: 'Flat 12' });
  expect(Math.abs(saved.latitude - 25.789)).toBeLessThan(0.01);
});

test('the confirmed spot pre-fills checkout, shows a Delivering-to card, and can be changed from there', async ({ page }) => {
  await page.goto(origin + '/');
  await page.evaluate(({ id }) => {
    localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 1 }]));
    localStorage.setItem('almina.delivery-area.v1', JSON.stringify({ emirate: 'Ras al-Khaimah', city: 'Al Ghubb' }));
    localStorage.setItem('almina.delivery-point.v1', JSON.stringify({ latitude: 25.79, longitude: 55.94, address: 'Al Ghubb, Ras Al Khaimah, UAE', emirate: 'Ras al-Khaimah', city: 'Al Ghubb', label: 'Home', building: 'Villa 4', flat: '2nd floor', note: 'Ring twice' }));
  }, { id: productId });
  await page.goto(origin + '/checkout?guest=1');
  await expect(page.getByLabel('Street address', { exact: true })).toHaveValue('Al Ghubb, Ras Al Khaimah, UAE');
  await expect(page.getByLabel('City / area', { exact: true })).toHaveValue('Al Ghubb');
  await expect(page.locator('input[name="maplink"]')).toHaveValue('https://www.google.com/maps/search/?api=1&query=25.79,55.94');
  await expect(page.locator('input[name="buildingname"]')).toHaveValue('Villa 4');
  await expect(page.locator('input[name="flatno"]')).toHaveValue('2nd floor');
  await expect(page.locator('input[name="note"]')).toHaveValue('Ring twice');
  await expect(page.getByText('Delivering to', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  const sheet=page.getByRole('dialog', { name: 'Where are we delivering?' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button',{name:'Edit',exact:true}).click();
  const details=page.getByRole('dialog',{name:'Add address details'});
  await details.getByLabel('Building or villa',{exact:true}).fill('Villa 9');
  await details.getByLabel('Flat / floor',{exact:true}).fill('');
  await details.getByRole('button',{name:'Save address',exact:true}).click();
  await expect(details).not.toBeVisible();
  await expect(page.locator('.qc-place-address').first()).toContainText('Villa 9');
  await expect(page.locator('input[name="buildingname"]')).toHaveValue('Villa 9');
  await expect(page.locator('input[name="flatno"]')).toHaveValue('');
});

test('a first-time visitor is asked where to deliver once, and Browse first keeps the sheet away', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto(origin + '/');
  const dialog = page.getByRole('dialog', { name: 'Where are we delivering?' });
  await expect(dialog).toBeVisible({ timeout: 8000 });
  await expect(dialog.getByRole('button', { name: 'Use current location', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Browse first', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(dialog).not.toBeVisible();
  await context.close();
});

test('mobile checkout preserves delivery details when going back and payment choices are keyboard accessible',async({page,request})=>{
 await page.setViewportSize({width:390,height:844});await prepare(page);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await expect(page.getByLabel('Name',{exact:true})).toHaveValue(customer.name);
 await page.getByRole('button',{name:'Review order',exact:true}).click();
 const cash=page.getByRole('radio',{name:/Cash on delivery/});await cash.focus();await page.keyboard.press('ArrowDown');
 await expect(page.getByRole('radio',{name:/Credit or debit card/})).toBeChecked();
 await expect(page.getByRole('button',{name:'Continue to test payment'})).toBeVisible();
 expect((await state(request)).orders).toHaveLength(0);
});

test('a signed-in customer is not asked again for details we hold, and can place the order straight away', async ({ page, request }) => {
  // A signed-in browser carries the session cookie; guest pages skip account reads entirely.
  await page.context().addCookies([{ name: 'almina_customer', value: 'a'.repeat(43), url: origin }]);
  await page.route('**/api/customer/me', route => route.fulfill({ json: { data: { id: 'c1', email: 'member@example.test',name:'Member Name',mobile:'0501234567' } } }));
  await page.route('**/api/customer/addresses', route => route.fulfill({ json: { data: [{ id: 'a1', label: 'Home', name: 'Member Name', mobile: '0501234567', emirate: 'Ras al-Khaimah', city: 'Al Ghubb',
    address: 'Al Ghubb, Ras Al Khaimah, UAE', buildingname: 'Villa 4', flatno: '', note: '', maplink: '', isDefault: true, coordinates: { latitude: 25.79, longitude: 55.94 } }] } }));
  await page.goto(origin + '/checkout?guest=1');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])), productId);
  await page.reload();
  // Contact is a summary row, not three empty fields; the default address is already chosen.
  await expect(page.getByText('Member Name', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Mobile number', { exact: true })).toBeHidden();
  await expect(page.getByText('Delivering to', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Building (optional)', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  const submitted = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/checkout');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  expect((await submitted).postDataJSON().customer).toMatchObject({ name: 'Member Name', email: 'member@example.test', mobile: '+971501234567', city: 'Al Ghubb' });
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  await expect(page.getByText('Order placed', { exact: true })).toBeVisible();
  expect((await state(request)).orders).toHaveLength(1);
});

for (const answer of ['yes', 'no'] as const) test(`after the order, a signed-in customer can say ${answer} to offers, and nothing is ticked for them`, async ({ page }) => {
  await page.context().addCookies([{ name: 'almina_customer', value: 'a'.repeat(43), url: origin }]);
  await page.route('**/api/customer/me', route => route.fulfill({ json: { data: { id: 'c1', email: 'member@example.test', name: 'Member Name', mobile: '0501234567', marketingWhatsapp: true } } }));
  await page.route('**/api/customer/addresses', route => route.fulfill({ json: { data: [{ id: 'a1', label: 'Home', name: 'Member Name', mobile: '0501234567', emirate: 'Ras al-Khaimah', city: 'Al Ghubb',
    address: 'Al Ghubb, Ras Al Khaimah, UAE', buildingname: 'Villa 4', flatno: '', note: '', maplink: '', isDefault: true, coordinates: { latitude: 25.79, longitude: 55.94 } }] } }));
  const saved: unknown[] = [];
  await page.route('**/api/customer/preferences', route => { saved.push(route.request().postDataJSON()); return route.fulfill({ json: { data: { ok: true } } }); });
  await page.goto(origin + '/checkout?guest=1');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])), productId);
  await page.reload();
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  const email = page.getByRole('checkbox', { name: 'Email me Al Mina Pharmacy deals', exact: true }), agree = page.getByRole('button', { name: 'Keep me posted', exact: true });
  // WhatsApp is already on, so only the missing channel is asked about, and agreeing needs a tick.
  await expect(email).not.toBeChecked(); await expect(agree).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'WhatsApp me Al Mina Pharmacy deals', exact: true })).toHaveCount(0);
  if (answer === 'yes') {
    await email.check(); await agree.click();
    await expect(page.getByText('You’re on the list.', { exact: false })).toBeVisible();
    expect(saved).toEqual([{ marketingEmail: true }]);
  } else {
    await page.getByRole('button', { name: 'No, thanks', exact: true }).click();
    await expect(email).toHaveCount(0); expect(saved).toEqual([]);
  }
});

const pinMap = (page: Parameters<typeof nextCheckoutPage>[0]) => page.getByRole('dialog', { name: 'Is the pin on the right building?' });
test('a missing pin opens the map itself, and the typed address stays as written', async ({ page }) => {
  await unpinned(page);
  await review(page);
  await expect(pinMap(page)).toBeVisible();
  // The browser gave no location, so the map opened on the city: that is nobody's address and cannot be confirmed.
  await expect(pinMap(page).getByText('We couldn’t get your location.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in here', exact: true }).click();
  const place = pinMap(page).getByRole('button', { name: 'Move the map to your building', exact: true });
  await page.waitForTimeout(1500);
  await expect(place).toBeDisabled();
  await pinMap(page).getByRole('application').focus();
  await page.keyboard.press('ArrowRight');
  await pinMap(page).getByRole('button', { name: 'Confirm location', exact: true }).click();
  await expect(pinMap(page)).toBeHidden();
  await expect(page.getByText('Location set.', { exact: false })).toBeVisible();
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/query=25\./);
  await expect(page.locator('input[name="address"]')).toHaveValue(customer.address);
  await expect(page.locator('input[name="buildingname"]')).toHaveValue(customer.buildingname);
  await review(page);
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
});

test('the map asks for the location as it opens and goes there, like the delivery apps', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 10 });
  await unpinned(page);
  await review(page);
  await pinMap(page).getByRole('button', { name: 'Confirm location', exact: true }).click();
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/query=25\.789/);
});

test('a location that arrives late does not pull the map from someone who already moved it', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (ok: (position: unknown) => void) => { (window as unknown as { late: () => void }).late = () => ok({ coords: { latitude: 25.6, longitude: 55.8, accuracy: 10 } }); } } }));
  await unpinned(page);
  await review(page);
  await page.getByRole('button', { name: 'Zoom in here', exact: true }).click();
  await pinMap(page).getByRole('application').focus();
  await page.keyboard.press('ArrowRight');
  const confirm = pinMap(page).getByRole('button', { name: 'Confirm location', exact: true });
  await expect(confirm).toBeEnabled();
  await page.evaluate(() => (window as unknown as { late: () => void }).late());
  await page.waitForTimeout(500);
  await confirm.click();
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/query=25\.79/);
});

for (const lang of ['en', 'ar']) test(`the pin is drawn on the spot that is saved (${lang})`, async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await context.addCookies([{ name: 'almina_lang', value: lang, url: origin }]);
  await unpinned(page);
  await page.locator('button[type="submit"]:visible').last().click();
  const surface = page.locator('.location-map-surface'), pin = page.locator('.location-map-pin svg');
  await expect(pin).toBeVisible();
  await expect.poll(async () => { const map = (await surface.boundingBox())!, tip = (await pin.boundingBox())!;
    return Math.max(Math.abs(map.x + map.width / 2 - (tip.x + tip.width / 2)), Math.abs(map.y + map.height / 2 - (tip.y + tip.height))); }).toBeLessThanOrEqual(1.5);
  // The "my location" button and the zoom buttons keep to their own sides.
  const mine = (await page.locator('.delivery-map-sheet').getByRole('button', { name: lang === 'ar' ? /موقعي/ : /current location/i }).boundingBox())!, zoom = (await page.locator('.leaflet-control-zoom').boundingBox())!;
  expect(mine.height).toBeGreaterThanOrEqual(44);
  expect(mine.x + mine.width <= zoom.x || zoom.x + zoom.width <= mine.x).toBe(true);
});

for (const [status, code] of [[503, 'SERVICE_UNAVAILABLE'], [429, 'RATE_LIMITED']] as const) test(`a pin can still be confirmed when the street name lookup answers ${status}`, async ({ page }) => {
  await page.route('**/api/checkout/location', route => route.fulfill({ status, json: { error: { code } } }));
  await unpinned(page);
  const typed = await page.locator('input[name="address"]').inputValue();
  await review(page);
  await page.getByRole('button', { name: 'Zoom in here', exact: true }).click();
  await expect(pinMap(page).getByRole('button', { name: 'Move the map to your building', exact: true })).toBeDisabled();
  await pinMap(page).getByRole('application').focus();
  await page.keyboard.press('ArrowRight');
  await expect(pinMap(page).getByText('We can’t show the street name right now.', { exact: false })).toBeVisible();
  await pinMap(page).getByRole('button', { name: 'Confirm location', exact: true }).click();
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/query=25\.79/);
  await expect(page.locator('input[name="address"]')).toHaveValue(typed);
});

test('a spot outside the UAE is refused even when an address is typed', async ({ page }) => {
  await page.route('**/api/checkout/location', route => route.fulfill({ status: 422, json: { error: { code: 'LOCATION_OUTSIDE_UAE' } } }));
  await unpinned(page);
  await review(page);
  await page.getByRole('button', { name: 'Zoom in here', exact: true }).click();
  await pinMap(page).getByRole('application').focus();
  await page.keyboard.press('ArrowRight');
  const confirm = pinMap(page).getByRole('button', { name: 'Confirm location', exact: true });
  await expect(confirm).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(confirm).toBeDisabled();
});

test('on a phone the map has one main button, no zoom buttons, and shows where the shopper is', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, permissions: ['geolocation'], geolocation: { latitude: 25.789, longitude: 55.943, accuracy: 10 } });
  const page = await context.newPage();
  await unpinned(page);
  await review(page);
  await expect(pinMap(page).locator('.location-map-me')).toBeVisible();
  await expect(pinMap(page).locator('.leaflet-control-zoom')).toBeHidden();
  await expect(pinMap(page).locator('.delivery-map-panel button')).toHaveCount(1);
  // The map credit is a condition of using the map, so the panel must not cover it.
  const credit = (await pinMap(page).locator('.leaflet-control-attribution').boundingBox())!, panel = (await pinMap(page).locator('.delivery-map-panel').boundingBox())!;
  expect(credit.y + credit.height).toBeLessThanOrEqual(panel.y + 1);
  await pinMap(page).getByRole('button', { name: 'Confirm location', exact: true }).click();
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/query=25\.789/);
  await context.close();
});

test('the map does not open while other details are missing', async ({ page }) => {
  await unpinned(page);
  await page.locator('input[name="buildingname"]').fill('');
  await review(page);
  await expect(page.locator('#checkout-error-coordinates')).toBeVisible();
  await expect(page.locator('#checkout-error-buildingname')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('a shopper who cannot set a pin can still order, and staff are told to confirm the spot', async ({ page, request }) => {
  await unpinned(page);
  const cannot = page.getByRole('button', { name: 'I can’t set my location', exact: true });
  await expect(cannot).toHaveCount(0); // Not offered before a try.
  await review(page);
  await pinMap(page).getByRole('button', { name: 'Close delivery area', exact: true }).click();
  await cannot.click();
  await review(page);
  const submitted = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/checkout');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  expect((await submitted).postDataJSON().customer.coordinates).toBeUndefined();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  expect((await state(request)).orders).toHaveLength(1);
  expect(await page.evaluate(() => sessionStorage.getItem('almina.checkout.draft.v1'))).toBeNull();
  await login(page, 'synthetic-admin', 'dashboard');
  await page.goto(adminOrigin + '/admin/orders?status=pending');
  await page.locator('a[href^="/admin/orders/"]').first().click();
  await expect(page.getByRole('region', { name: 'Order summary', exact: true })).toContainText('No map pin');
});

test('when delivery areas need the spot there is no way round it', async ({ page }) => {
  await page.route('**/api/checkout/quote', route => route.fulfill({ status: 422, json: { error: { code: 'DELIVERY_LOCATION_REQUIRED' } } }));
  await unpinned(page);
  await review(page);
  await pinMap(page).getByRole('button', { name: 'Close delivery area', exact: true }).click();
  await page.getByRole('button', { name: 'I can’t set my location', exact: true }).click();
  await review(page);
  await expect(page.locator('#checkout-error-coordinates')).toContainText('We need your spot on the map');
  await expect(page.getByRole('button', { name: 'I can’t set my location', exact: true })).toHaveCount(0);
  await dropPin(page);
  await expect(page.locator('#checkout-error-coordinates')).toHaveCount(0);
});

test('a pin from the device asks to be checked on the map', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'], { origin });
  await context.setGeolocation({ latitude: 25.789, longitude: 55.943, accuracy: 10 });
  await unpinned(page);
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await page.getByRole('button', { name: 'Is the pin on the right building? Check on the map', exact: true }).click();
  await pinMap(page).getByRole('button', { name: 'Confirm location', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Is the pin on the right building? Check on the map', exact: true })).toHaveCount(0);
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/25\.789/);
});

test('going back to the basket keeps the typed details and the pin; a newer saved spot wins', async ({ page }) => {
  await unpinned(page);
  await dropPin(page);
  await review(page);
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
  await page.goto(origin + '/cart');
  await page.goto(origin + '/checkout?guest=1');
  await expect(page.locator('input[name="name"]')).toHaveValue(customer.name);
  await expect(page.locator('input[name="buildingname"]')).toHaveValue(customer.buildingname);
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/25\.789,55\.943/);
  await review(page);
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
  await page.goto(origin + '/cart');
  await page.evaluate(() => localStorage.setItem('almina.delivery-point.v1', JSON.stringify({ latitude: 25.71, longitude: 55.82, address: 'Newer street, Ras Al Khaimah, UAE', emirate: 'Ras al-Khaimah', city: 'Newer area', building: 'Newer villa', flat: '', note: '', label: 'Home' })));
  await page.goto(origin + '/checkout?guest=1');
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/25\.71,55\.82/);
  await expect(page.locator('input[name="name"]')).toHaveValue(customer.name);
});

test('a pin dropped before choosing the emirate stays on the order', async ({ page }) => {
  await unpinned(page);
  await dropPin(page);
  await page.getByRole('combobox', { name: 'Emirate', exact: true }).selectOption('Dubai');
  await expect(page.locator('input[name="maplink"]')).toHaveValue(/25\.789,55\.943/);
  await review(page);
  await expect(page.getByRole('button', { name: /^Place order/ })).toBeVisible();
});

test('a separate WhatsApp number from another country reaches the staff order page', async ({ page }) => {
  await unpinned(page);
  await page.getByRole('checkbox', { name: 'WhatsApp is the same number', exact: true }).uncheck();
  await page.getByRole('combobox', { name: 'Country code for WhatsApp number', exact: true }).selectOption('GB');
  await page.locator('[data-phone-for="whatsapp"]').fill('07911 123456');
  await dropPin(page);
  await review(page);
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  await login(page, 'synthetic-admin', 'dashboard');
  await page.goto(adminOrigin + '/admin/orders?status=pending');
  await page.locator('a[href^="/admin/orders/"]').first().click();
  const summary = page.getByRole('region', { name: 'Order summary', exact: true });
  await expect(summary).toContainText('WhatsApp: +44 791 112 3456');
  await expect(summary.getByRole('link', { name: 'WhatsApp', exact: true })).toHaveAttribute('href', 'https://wa.me/447911123456');
  await expect(summary.getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', 'tel:+971501234567');
});

for (const lang of ['en', 'ar']) test(`delivery reads as free and instructions reach staff in English (${lang})`, async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page);
  if (lang === 'ar') { await context.addCookies([{ name: 'almina_lang', value: 'ar', url: origin }]); await page.reload(); }
  else await page.getByRole('button', { name: 'Back', exact: true }).click();
  const note = page.locator('input[name="note"]');
  // The saved details can still be loading after a reload, so open the fold only while it is there.
  await expect(async () => {
    if (!await note.isVisible()) await page.locator('.checkout-unfold').first().click({ timeout: 1000 });
    await expect(note).toBeVisible({ timeout: 1000 });
  }).toPass();
  await note.fill('Blue gate');
  await page.locator('button[type="submit"]:visible').last().click();
  const ar = lang === 'ar';
  await expect(page.locator('.checkout-bill dd').filter({ hasText: ar ? 'مجاني' : 'FREE' })).toBeVisible();
  const choices = page.getByRole('group', { name: ar ? 'تعليمات التوصيل (اختياري)' : 'Delivery instructions (optional)' });
  await expect(choices.getByRole('button')).toHaveCount(2);
  expect((await choices.getByRole('button').first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await choices.getByRole('button').first().click();
  await expect(choices.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: `../adland/instructions-${lang}.png`, fullPage: true });
  const submitted = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/api/checkout');
  await page.locator('.checkout-mobile-action button').click();
  expect((await submitted).postDataJSON().customer.note).toBe('Do not ring the bell | Blue gate');
});

/** What a tab opened before an update meets: files it has not fetched yet are gone. */
const dropNewFiles = (page: Parameters<typeof nextCheckoutPage>[0]) => page.route(/\/_next\/static\/.*\.(js|css)/, route => route.fulfill({ status: 404, body: 'gone' }));

test('a map that cannot be downloaded never takes the page down, and a refresh keeps the typed details', async ({ page }) => {
  await unpinned(page);
  const typed = await page.locator('input[name="address"]').inputValue();
  await dropNewFiles(page);
  await review(page);
  const failure = page.getByRole('dialog', { name: 'The map couldn’t load' });
  await expect(failure).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unable to load this page' })).toHaveCount(0);
  await page.unrouteAll();
  await failure.getByRole('button', { name: 'Refresh page', exact: true }).click();
  await expect(page.locator('input[name="address"]')).toHaveValue(typed);
  await review(page);
  await expect(pinMap(page)).toBeVisible();
});

test('the delivery sheet stays usable when only the map file is missing', async ({ page }) => {
  await page.goto(origin + '/');
  await page.getByRole('button', { name: /^Deliver to/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Where are we delivering?' });
  await expect(sheet).toBeVisible();
  await dropNewFiles(page);
  await sheet.getByRole('button', { name: 'Choose on map', exact: true }).click();
  await expect(page.getByText('The map couldn’t load')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unable to load this page' })).toHaveCount(0);
});

test('a file dropped once by a weak connection is fetched again', async ({ page }) => {
  await unpinned(page);
  const dropped = new Set<string>();
  await page.route(/\/_next\/static\/.*\.js/, route => { const url = route.request().url(); if (dropped.has(url)) return route.fallback(); dropped.add(url); return route.abort(); });
  await review(page);
  await expect(pinMap(page).getByRole('application')).toBeVisible();
  expect(dropped.size).toBeGreaterThan(0);
});

/** Presses one key at a time without tapping the field again, as on a phone. A field that is hidden or replaced closes the keyboard. */
async function typeOn(page: Page, field: Locator, text: string) {
  for (const key of text) {
    await page.keyboard.press(key);
    await expect(field, `after "${key}"`).toBeFocused();
    await expect(field, `after "${key}"`).toBeVisible();
  }
}
async function memberCheckout(page: Page, { mobile = '0501234567', address = 'Al Ghubb, Ras Al Khaimah, UAE' } = {}) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: 'almina_customer', value: 'a'.repeat(43), url: origin }]);
  await page.route('**/api/customer/me', route => route.fulfill({ json: { data: { id: 'c1', email: 'member@example.test', name: 'Member Name', mobile } } }));
  await page.route('**/api/customer/addresses', route => route.fulfill({ json: { data: [{ id: 'a1', label: 'Home', name: 'Member Name', mobile, emirate: 'Ras al-Khaimah', city: 'Al Ghubb',
    address, buildingname: 'Villa 4', flatno: '', note: '', maplink: '', isDefault: true, coordinates: { latitude: 25.79, longitude: 55.94 } }] } }));
  await page.goto(origin + '/checkout?guest=1');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])), productId);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Review order', exact: true })).toBeEnabled();
}
test('correcting a refused mobile number keeps the field open and focused on every digit', async ({ page }) => {
  await memberCheckout(page, { mobile: '0721' });
  await expect(page.getByText('Member Name', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  const mobile = page.locator('[data-phone-for="mobile"]');
  await expect(mobile).toBeFocused();
  await expect(mobile).toHaveAttribute('aria-invalid', 'true');
  await mobile.press('ControlOrMeta+a');
  await typeOn(page, mobile, '0501234567');
  await expect(mobile).toHaveValue('0501234567');
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
});
test('Done keeps the contact fields open until the number can be used', async ({ page }) => {
  await memberCheckout(page);
  const mobile = page.locator('[data-phone-for="mobile"]'), done = page.getByRole('button', { name: 'Done', exact: true });
  await page.locator('.pf-contact').getByRole('button', { name: 'Edit', exact: true }).click();
  await mobile.fill('0501');
  await done.click();
  await expect(mobile).toBeFocused();
  await typeOn(page, mobile, '234567');
  await done.click();
  await expect(mobile).toBeHidden();
  await expect(page.locator('.pf-contact')).toContainText('+971 50 123 4567');
});
test('typing a missing street does not fold the address away', async ({ page }) => {
  await memberCheckout(page, { address: '' });
  await page.getByRole('button', { name: 'Review order', exact: true }).click();
  const street = page.locator('[name="address"]');
  await expect(street).toBeFocused();
  await typeOn(page, street, 'Road');
  await expect(street).toHaveValue('Road');
});
