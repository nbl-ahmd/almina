import type { Page } from '@playwright/test';
import { test, expect, checkoutOrigin, nextCheckoutPage, reset, state, commerceOrigin } from './fixtures';
const key = 'almina.optional-usage.v4';
/** The footer controls, apart from the first-visit popup that offers the same answers. */
const settings = (page: Page) => page.getByRole('region', { name: 'Cookie settings' });
test.beforeEach(async ({ request }) => { await reset(request); });
for (const width of [360, 390, 768, 1280]) test(`optional usage at ${width}px requires consent and withdrawal stops reports`, async ({ page, request }) => {
  await page.setViewportSize({ width, height: 900 });
  const reports: unknown[] = [];
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/commerce-events') reports.push(req.postDataJSON()); });
  await nextCheckoutPage(page);
  expect(reports).toEqual([]);
  const allow = settings(page).getByRole('button', { name: 'Accept all', exact: true });
  await allow.focus(); await page.keyboard.press('Enter');
  await expect(page.getByText('Optional analytics: on.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const received = page.waitForResponse(res => new URL(res.url()).pathname === '/api/commerce-events' && res.status() === 204);
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  await received;
  expect(reports).toEqual([{ event: 'checkout_confirmed', consent: true }]);
  expect((await state(request)).orders).toHaveLength(1);
  await settings(page).getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await settings(page).getByRole('button', { name: 'Reject optional', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('error')));
  await page.reload(); await expect(page.getByText('Optional analytics: off.', { exact: true })).toBeVisible();
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe('declined');
  await page.evaluate(() => window.dispatchEvent(new Event('error')));
  expect(reports).toHaveLength(1);
});
test('browser privacy signal overrides stored opt-in and blocks collection', async ({ page }) => {
  await page.addInitScript(storageKey => { localStorage.setItem(storageKey, 'allowed'); Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }); }, key);
  const reports: unknown[] = [];
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/commerce-events') reports.push(req.postDataJSON()); });
  await page.goto(checkoutOrigin + '/cart');
  await expect(page.getByText('Optional analytics: off.', { exact: true })).toBeVisible();
  await settings(page).getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await expect(settings(page).getByRole('button', { name: 'Accept all', exact: true })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event('error')));
  expect(reports).toEqual([]);
});
test('consented client errors expose only a coarse enum and storage withdrawal is honored', async ({ page }) => {
  await page.goto(checkoutOrigin + '/cart');
  await settings(page).getByRole('button', { name: 'Accept all', exact: true }).click();
  const received = page.waitForResponse(res => new URL(res.url()).pathname === '/api/commerce-events');
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'synthetic private order marker' })));
  const response = await received; expect(response.status()).toBe(204);
  expect(response.request().postDataJSON()).toEqual({ event: 'client_error', consent: true });
  await page.evaluate(storageKey => { localStorage.removeItem(storageKey); window.dispatchEvent(new StorageEvent('storage', { key: storageKey })); }, key);
  await expect(settings(page).getByRole('button', { name: 'Accept all', exact: true })).toBeVisible();
});
test('daily totals need no permission, hold nothing about the visitor and stop for a privacy signal', async ({ page, browser }) => {
  // The shop does not count automated browsers without permission, so this case presents an ordinary one.
  const ordinary = () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => 'Mozilla/5.0 (Macintosh) Chrome/140.0.0.0 Safari/537.36' }); };
  const watch = (target: Page) => { const reports: unknown[] = []; target.on('request', req => { if (new URL(req.url()).pathname === '/api/commerce-events') reports.push(req.postDataJSON()); }); return reports; };
  await page.addInitScript(ordinary);
  const reports = watch(page), stored = () => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage), document.cookie].join('|'));
  await page.goto(checkoutOrigin + '/cart');
  await expect.poll(() => reports).toContainEqual({ event: 'page_viewed', consent: false });
  const before = await stored();
  await settings(page).getByRole('button', { name: 'Reject optional', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('error')));
  await expect.poll(() => reports).toContainEqual({ event: 'client_error', consent: false });
  expect((await stored()).split('|').filter(name => !before.split('|').includes(name))).toEqual([key]);
  const context = await browser.newContext(), guarded = await context.newPage();
  await guarded.addInitScript(ordinary); await guarded.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }));
  const none = watch(guarded); await guarded.goto(checkoutOrigin + '/cart'); await guarded.evaluate(() => window.dispatchEvent(new Event('error')));
  await guarded.waitForTimeout(1000); expect(none).toEqual([]); await context.close();
});
test('default-off storefront provides no analytics controls and rejects collector requests', async ({ page, request }) => {
  await page.goto('/'); await expect(settings(page)).toHaveCount(0);
  expect((await request.post('http://127.0.0.1:4710/api/commerce-events', { data: { event: 'client_error', consent: true } })).status()).toBe(404);
});
test('consented cart, quote and checkout failure events never replace authoritative order state', async ({ page, request }) => {
  await nextCheckoutPage(page);
  await settings(page).getByRole('button', { name: 'Accept all', exact: true }).click();
  const reports: unknown[] = [];
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/commerce-events') reports.push(req.postDataJSON()); });
  await page.goto(checkoutOrigin + '/cart');
  const cart = page.waitForResponse(res => new URL(res.url()).pathname === '/api/commerce-events' && res.request().postDataJSON().event === 'cart_updated');
  await page.getByRole('button', { name: 'Decrease Synthetic care product quantity', exact: true }).click();
  expect((await cart).status()).toBe(204);
  await nextCheckoutPage(page);
  expect((await request.post(commerceOrigin + '/__fixture/price')).status()).toBe(204);
  const failure = page.waitForResponse(res => new URL(res.url()).pathname === '/api/commerce-events' && res.request().postDataJSON().event === 'checkout_failed');
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.locator('[role="alert"]').first()).toContainText('Prices or delivery have changed');
  expect((await failure).status()).toBe(204);
  // Consented navigation may also report page_viewed; retain strict commerce sequencing
  // without depending on the hydration timer winning the reporter's consent setup.
  const commerceReports=reports.filter(report=>report&&typeof report==='object'&&'event' in report&&['cart_updated','checkout_reviewed','checkout_failed'].includes(String(report.event)));
  expect(commerceReports).toEqual([{ event: 'cart_updated', consent: true }, { event: 'checkout_reviewed', consent: true }, { event: 'checkout_failed', consent: true }]);
  for(const report of reports){expect(report).toMatchObject({consent:true});expect(Object.keys(report as object).sort()).toEqual(['consent','event']);}
  expect((await state(request)).orders).toHaveLength(0); expect((await state(request)).stock).toBe(4);
});
