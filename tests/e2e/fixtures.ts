import { adminRoute } from '../../apps/web/src/lib/security/admin-origin';
import { test as base, expect, type Page, type APIRequestContext, type Locator } from '@playwright/test';
export const commerceOrigin = 'http://127.0.0.1:4730';
// The admin test server answers as the shop on 127.0.0.1 and as the admin host on localhost. Admin specs use adminOrigin,
// so E2E_ADMIN_HOST=second runs them all on the admin host; their shopper steps use adminShopOrigin, as the shop does.
export const adminShopOrigin = 'http://127.0.0.1:4720';
export const adminOrigin = process.env.E2E_ADMIN_HOST === 'second' ? 'http://localhost:4720' : adminShopOrigin;
export const customer = { name: 'Synthetic', mobile: '0501234567', email: 'synthetic@example.invalid',
  emirate: 'Ras al-Khaimah', city: 'City A', address: 'Synthetic address', buildingname: 'Synthetic building', payment: 'cash' };
/** Drops the delivery pin through the map picker's own coordinate boxes, which need no browser location. */
export async function dropPin(page: Page, latitude = 25.789, longitude = 55.943) {
  const open = page.getByRole('button', { name: /^(Set or adjust pin|تحديد أو تعديل الدبوس)$/ });
  const arabic = /[\u0600-\u06FF]/.test(await open.innerText());
  await open.click();
  for (const [name, value] of [[arabic ? 'خط عرض التوصيل' : 'Delivery latitude', latitude], [arabic ? 'خط طول التوصيل' : 'Delivery longitude', longitude]] as const) {
    const box = page.getByLabel(name, { exact: true });
    await box.fill(String(value));
    await box.blur();
  }
  await page.getByRole('button', { name: arabic ? 'إغلاق الخريطة' : 'Close map', exact: true }).click();
}
/** Fills the checkout contact and address fields, then pins the delivery spot. */
export async function fillDetails(page: Page, values: Partial<typeof customer> & Record<string, string> = customer, { pin = true } = {}) {
  for (const [name, value] of Object.entries(values)) {
    if (name === 'payment') continue;
    // The number boxes keep what was typed; a hidden field of the same name carries the joined value.
    const field = page.locator(name === 'mobile' || name === 'whatsapp' ? `[data-phone-for="${name}"]` : `[name="${name}"]`);
    if (name === 'emirate') await field.selectOption(value as string); else await field.fill(value as string);
  }
  // Last, because choosing another emirate afterwards would clear it.
  if (pin) await dropPin(page);
}
export const productId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
export const test = base.extend<{ isolatedNetwork: void; expectedReactBoundaryFailure: boolean }>({
  expectedReactBoundaryFailure: [false, { option: true }],
  isolatedNetwork: [async ({ page, expectedReactBoundaryFailure }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    // On the admin address, note anything the moved admin host would stop serving: such a request breaks a screen after the move.
    const refusedAfterMove: string[] = [];
    if (process.env.E2E_ADMIN_HOST === 'second') page.context().on('request', sent => {
      const url = new URL(sent.url());
      if (url.origin !== adminOrigin || url.pathname.startsWith('/__')) return;
      const route = adminRoute(new Request(url, { method: sent.method(), headers: { host: url.host, ...(sent.resourceType() === 'document' ? { 'sec-fetch-dest': 'document' } : {}) } }),
        { WEB_ORIGIN: adminShopOrigin, ADMIN_ORIGIN: adminOrigin, ADMIN_HOST_MODE: 'moved' });
      if (route.kind === 'notFound' || (route.kind === 'redirect' && route.to.origin !== adminOrigin)) refusedAfterMove.push(`${sent.method()} ${url.pathname}`);
    });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (['127.0.0.1', 'localhost'].includes(url.hostname) || url.hostname.endsWith('.localhost')) { await route.continue(); return; }
      if (route.request().resourceType() === 'image') {
        await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="#eee"/></svg>' }); return;
      }
      await route.abort('blockedbyclient');
    });
    await use();
    expect(refusedAfterMove, 'Requests the moved admin host would refuse').toEqual([]);
    if (expectedReactBoundaryFailure) {
      // React 419 reports intentional aborted SSR Suspense boundaries; every other error fails.
      // Reporting depends on hydration timing; an observed error boundary is asserted in the test.
      expect(errors.length).toBeLessThanOrEqual(2);
      for (const error of errors) expect(error).toMatch(/^Minified React error #419; visit https:\/\/react\.dev\/errors\/419 /);
    } else expect(errors, 'Unexpected JavaScript errors').toEqual([]);
  }, { auto: true }],
});
export { expect };
export async function reset(request: APIRequestContext) {
  expect((await request.get(commerceOrigin + '/__fixture/health')).status()).toBe(200);
  expect((await request.post(commerceOrigin + '/__fixture/reset')).ok()).toBeTruthy();
}
export async function state(request: APIRequestContext): Promise<{
  stock: number; receipts: number; orders: { _id: string; orderId: string; status: string; totals: { totalMinor: number } }[];
}> { return (await request.get(commerceOrigin + '/__fixture/state')).json(); }
export const checkoutOrigin = 'http://127.0.0.1:4740';
/** A guest checkout with the details filled and reviewed. `pin: false` stops before review, for tests of the location buttons. */
export async function nextCheckoutPage(page: Page, { pin = true } = {}) {
  await page.goto(checkoutOrigin + '/checkout?guest=1');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])), productId);
  await page.reload();
  await fillDetails(page, customer, { pin });
  if (!pin) return;
  const review=page.getByRole('button',{name:'Review order',exact:true});
  if(await review.isVisible())await review.click();else await page.getByRole('button',{name:'Continue to payment',exact:true}).click();
  await expect(page.getByRole('button', { name: 'Place order — AED 40.00', exact: true })).toBeVisible();
}
export async function login(page: Page, username = 'synthetic-admin', landing:'dashboard'|'orders'='dashboard') {
  await page.goto(adminOrigin + '/admin/login');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill('synthetic-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(adminOrigin + (landing==='orders'?'/admin/orders?status=pending':'/admin'));
  await expect(page.getByRole('heading', { name: landing==='orders'?'Orders':'Dashboard', exact: true })).toBeVisible();
  await streamSettled(page);
}
export async function openAdminSection(page: Page, name: string) {
  // Below 768px the administration navigation is a drawer. Open it first so the
  // test follows the same path a phone user does instead of assuming the
  // sidebar is already on screen.
  const toggle = page.getByRole('button', { name: 'Menu', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByRole('link', { name, exact: true }).click();
}
// The admin pages stream: Next writes the finished page into a hidden container
// and swaps it in while the page hydrates. Until that swap lands the document
// briefly holds two copies of every control, and label queries can match the
// hidden one. Wait for load, then for a quiet DOM window so hydration and the
// streamed swap have both finished before the test starts querying.
export async function streamSettled(page: Page) {
  await page.waitForLoadState('load');
  await page.evaluate(() => new Promise<void>((settle) => {
    let quiet = window.setTimeout(finish, 300);
    const stop = window.setTimeout(finish, 10000);
    const observer = new MutationObserver(() => {
      clearTimeout(quiet);
      quiet = window.setTimeout(finish, 300);
    });
    function finish() {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(stop);
      settle();
    }
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  }));
}

/** Clicks a control that asks for confirmation, accepting the admin confirm dialog (or a native prompt on legacy surfaces). */
export async function confirmClick(page: Page, control: Locator) {
  page.once('dialog', dialog => void dialog.accept());
  await control.click();
  const dialog = page.getByRole('alertdialog');
  try { await dialog.waitFor({ state: 'visible', timeout: 1500 }); } catch { return; }
  await dialog.getByRole('button').last().click();
  await dialog.waitFor({ state: 'hidden' });
}

/** The product editor keeps channels, care, identifiers and variants under one disclosure. */
export async function openMoreDetails(page: Page) {
  const summary = page.locator('summary').filter({ hasText: 'More details' });
  if (!(await page.locator('details[open] > summary').filter({ hasText: 'More details' }).count())) await summary.click();
}
export const saveProductButton = (page: Page) => page.getByRole('button', { name: /^(Save & publish|Save draft)$/ });
export const savedToast = (page: Page) => page.getByText(/^(Saved and live|Saved as draft|Saved successfully\.|Product and channel prices saved\.)/).first();

/** Brand and category are required, searchable and creatable; this picks or adds the value through the real control. */
async function pickCombo(page: Page, name: string, value: string) {
  const trigger = page.getByRole('combobox', { name, exact: true });
  await trigger.click();
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
  await expect(trigger).toContainText(value);
}
export async function chooseBrand(page: Page, value = 'Synthetic Brand') {
  const trigger = page.getByRole('combobox', { name: 'Brand', exact: true });
  if ((await trigger.textContent())?.includes('Choose or add')) await pickCombo(page, 'Brand', value);
}
export const chooseCategory = (page: Page, value = 'Synthetic category') => pickCombo(page, 'Category', value);
/** Stands in for Cloudinary: the browser uploads straight to it and the fixture records that each asset exists. Also records
 *  any request that carries a file to the admin gateway, which must never happen for pictures. */
export async function storage(page: Page, request: APIRequestContext) {
  const uploads: string[] = [], viaServer: string[] = [];
  page.on('request', sent => {
    if (sent.method() === 'GET' || !sent.url().startsWith(adminOrigin + '/api/')) return;
    if (/filename="[^"]+"\r\nContent-Type: image\//.test(sent.postDataBuffer()?.toString('latin1') ?? '')) viaServer.push(sent.url());
  });
  await page.route('https://api.cloudinary.com/**', async route => {
    const publicId = /name="public_id"\r\n\r\n([^\r]+)/.exec(route.request().postDataBuffer()?.toString('latin1') ?? '')?.[1] ?? '';
    uploads.push(publicId);
    await request.post(`${commerceOrigin}/__fixture/media-asset?publicId=${encodeURIComponent(publicId)}`);
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' });
  });
  return { uploads, viaServer };
}
