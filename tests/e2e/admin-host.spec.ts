import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { test, expect, reset, openAdminSection, streamSettled, adminShopOrigin, commerceOrigin, customer, productId } from './fixtures';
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
  expect(await context.cookies(adminShopOrigin)).toEqual([]);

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
  // Plain files say it too, and the shop's sitemap and feeds are not served here at all.
  expect((await page.request.get(adminHost + '/robots.txt')).headers()['x-robots-tag']).toBe('noindex, nofollow');
  for (const file of ['/sitemap.xml', '/sitemaps/products/first.xml', '/feeds/google.xml']) {
    const answer = await page.request.get(adminHost + file);
    expect(answer.status(), file).toBe(404); expect(answer.headers()['x-robots-tag'], file).toBe('noindex, nofollow');
  }
});

// The admin already moved (ADMIN_HOST_MODE=moved), on two real host names.
const moved = { shop: 'http://shop.localhost:4752', admin: 'http://admin.localhost:4752' };
const asHost = (request: APIRequestContext, host: 'shop' | 'admin', path: string, method = 'GET') =>
  request.fetch('http://127.0.0.1:4752' + path, { method, maxRedirects: 0, headers: { host: new URL(moved[host]).host, 'sec-fetch-dest': 'document', origin: moved[host], 'x-csrf-protection': '1' } });

test.describe('moved admin in the browser', () => {
test.use({ serviceWorkers: 'allow' });
test('the moved admin uses short addresses from sign-in to sign-out', async ({ page, request }) => {
  await reset(request);
  const shopTelemetry: string[] = [], longPages: string[] = [], consoleErrors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('request', sent => { if (/\/api\/(commerce-events|search\/events)/.test(sent.url())) shopTelemetry.push(sent.url()); });
  page.on('framenavigated', frame => { if (frame === page.mainFrame() && new URL(frame.url()).pathname.startsWith('/admin')) longPages.push(frame.url()); });
  await page.goto(moved.admin + '/');
  await expect(page).toHaveURL(moved.admin + '/login');
  await page.getByLabel('Username', { exact: true }).fill('synthetic-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(moved.admin + '/');
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await streamSettled(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/admin/manifest-host.webmanifest');
  await expect(page.getByRole('link', { name: 'View storefront' }).first()).toHaveAttribute('href', moved.shop + '/');
  expect(await page.locator('a[href^="/admin"]').count()).toBe(0);

  for (const [name, path] of [['Orders', '/orders'], ['Products', '/products'], ['Categories', '/categories']] as const) {
    await openAdminSection(page, name);
    await expect(page).toHaveURL(moved.admin + path);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Categories' })).toBeVisible();
  await page.goto(moved.admin + '/products?view=all');
  await page.getByRole('search').getByRole('searchbox').fill('Synthetic');
  await page.getByRole('search').getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/^http:\/\/admin\.localhost:4752\/products\?/);
  expect(longPages).toEqual([]);

  // Old bookmarks and staff email links still arrive.
  await page.goto(moved.admin + '/admin/orders?status=pending');
  await expect(page).toHaveURL(moved.admin + '/orders?status=pending');
  await page.goto(moved.shop + '/admin/orders?status=pending');
  await expect(page).toHaveURL(moved.admin + '/orders?status=pending');
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();

  // The notification worker may cover the whole admin host, and is allowed only there.
  expect(await page.evaluate(async () => new URL((await navigator.serviceWorker.register('/admin/worker.js', { scope: '/' })).scope).pathname)).toBe('/');
  expect(shopTelemetry).toEqual([]);

  await page.getByRole('button', { name: 'Sign out', exact: true }).first().click();
  await expect(page).toHaveURL(moved.admin + '/login');
  expect(consoleErrors).toEqual([]);

  // A session that ends while the console is open leads back to the short sign-in address from an in-app click.
  await page.getByLabel('Username', { exact: true }).fill('synthetic-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await streamSettled(page);
  await page.context().clearCookies();
  await openAdminSection(page, 'Orders');
  await expect(page).toHaveURL(moved.admin + '/login');
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
});
});

test('the moved shop address has no admin left, and the admin address serves nothing else', async ({ request }) => {
  const handover = await asHost(request, 'shop', '/admin/orders?status=pending');
  expect([handover.status(), handover.headers()['location']]).toEqual([307, moved.admin + '/orders?status=pending']);
  for (const path of ['/api/admin/auth/me', '/api/growth/admin/coupons', '/api/wholesale/admin/types', '/api/marketing/templates']) {
    expect((await asHost(request, 'shop', path)).status(), path).toBe(404);
  }
  expect((await asHost(request, 'shop', '/api/admin/auth/login', 'POST')).status()).toBe(404);
  expect((await asHost(request, 'admin', '/api/checkout/quote', 'POST')).status()).toBe(404);
  expect((await asHost(request, 'shop', '/cart')).status()).toBe(200);
  const away = await asHost(request, 'admin', '/cart');
  expect([away.status(), away.headers()['location']]).toEqual([307, moved.shop + '/cart']);
  const signIn = await asHost(request, 'admin', '/login');
  expect(signIn.status()).toBe(200);
  expect(signIn.headers()['cache-control']).toContain('no-store');
  expect(signIn.headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect(signIn.headers()['content-security-policy']).toContain("'nonce-");
  expect(signIn.headers()['permissions-policy']).toContain('geolocation=()');
  expect((await asHost(request, 'admin', '/service-worker.js')).status()).toBe(404);
  expect((await asHost(request, 'admin', '/admin/worker.js')).headers()['service-worker-allowed']).toBe('/');
  expect((await asHost(request, 'shop', '/admin/worker.js')).headers()['service-worker-allowed']).toBeUndefined();
});
