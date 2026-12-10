import { randomUUID } from 'node:crypto';
import { test, expect, reset, streamSettled, adminOrigin, commerceOrigin, customer, productId } from './fixtures';
// The same server answers on a second address, as admin.alminapharmacy.com will. Cookies and origins are separate.
const adminHost = 'http://localhost:4720';
const sectionId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const staff = { origin: adminHost, 'x-csrf-protection': '1' };
test.beforeEach(async ({ request }) => { await reset(request); });

test('staff sign in on the admin address, save, follow live orders and sign out', async ({ page, request, context }) => {
  const stream = page.waitForRequest(req => req.url() === commerceOrigin + '/api/orders/events/stream');
  await page.goto(adminHost + '/admin/login');
  await page.getByLabel('Username', { exact: true }).fill('synthetic-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(adminHost + '/admin');
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await streamSettled(page);
  expect((await stream).headers()['x-stream-ticket']).toMatch(/^[A-Za-z0-9_-]{43}$/);
  await expect(page.getByRole('status').filter({ hasText: 'Live' }).first()).toBeVisible();
  // The session belongs to this address alone.
  expect((await context.cookies(adminHost)).map(cookie => cookie.name)).toContain('almina_session');
  expect(await context.cookies(adminOrigin)).toEqual([]);

  const created = await request.post(commerceOrigin + '/api/orders', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' },
    data: { customer, items: [{ productId, quantity: 1 }], idempotencyKey: randomUUID() } });
  expect(created.status()).toBe(201);
  await expect(page.getByRole('link', { name: /1 order awaiting confirmation/ })).toBeVisible({ timeout: 10000 });

  // One staff request through each gateway that checks where it came from.
  expect((await page.request.put(adminHost + `/api/admin/category/${sectionId}`, { headers: staff, data: { name: 'Synthetic category' } })).status()).toBe(200);
  for (const path of ['/api/growth/admin/delivery', '/api/wholesale/admin/types', '/api/marketing/campaigns'])
    expect((await page.request.post(adminHost + path, { headers: staff, data: {} })).status(), path).not.toBe(403);

  const refused = await page.request.post(adminHost + '/api/admin/events/ticket', { headers: { origin: 'https://evil.example' } });
  expect(refused.status()).toBe(403);
  expect((await page.request.post(adminHost + '/api/admin/auth/logout', { headers: staff, data: {} })).ok()).toBeTruthy();
  await page.goto(adminHost + '/admin/orders');
  await expect(page).toHaveURL(/\/admin\/login/);
});

test('shop requests never accept the admin address, and its pages stay out of search results', async ({ page }) => {
  // The checkout server has ordering and measurement switched on, so these routes reach their origin check.
  const shops = [[adminHost, ['/api/saved-products', '/api/customer/logout', '/api/growth/unsubscribe', '/api/wholesale/quote']],
    ['http://localhost:4740', ['/api/checkout/quote', '/api/commerce-events', '/api/search/events']]] as const;
  for (const [host, paths] of shops) for (const path of paths) {
    const response = await page.request.post(host + path, { headers: { origin: host, 'x-csrf-protection': '1', 'x-search-consent': '1' }, data: {} });
    expect(response.status(), path).toBe(403);
  }
  expect((await page.request.get(adminHost + '/')).headers()['x-robots-tag']).toBe('noindex, nofollow');
});

test('a person opening a shop page on the admin host is taken to the shop; admin pages stay', async ({ request }) => {
  const visit = (path: string, host: string) => request.get('http://127.0.0.1:4752' + path, { maxRedirects: 0, headers: { host, 'sec-fetch-dest': 'document' } });
  const moved = await visit('/wholesale?invite=synthetic', 'admin.localhost:4752');
  expect([moved.status(), moved.headers()['location']]).toEqual([307, 'http://shop.localhost:4752/wholesale?invite=synthetic']);
  expect((await visit('/', 'admin.localhost:4752')).headers()['location']).toBe('http://shop.localhost:4752/');
  expect((await visit('/admin/login', 'admin.localhost:4752')).status()).toBe(200);
  expect((await visit('/cart', 'shop.localhost:4752')).status()).toBe(200);
});
