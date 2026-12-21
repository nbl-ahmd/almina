import { test, expect, reset, login, adminOrigin } from './fixtures';

const shellUa = 'Mozilla/5.0 (Linux; Android 17; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 AlminaAndroid/1.0.0';
const fakeCapacitor = () => {
  const listeners = new Map<string, (data: { value?: string }) => void>();
  (window as unknown as { __native: string[] }).__native = [];
  const log = (name: string) => (window as unknown as { __native: string[] }).__native.push(name);
  (window as unknown as { Capacitor: unknown }).Capacitor = { Plugins: {
    PushNotifications: {
      async checkPermissions() { return { receive: 'granted' }; }, async requestPermissions() { return { receive: 'granted' }; },
      async createChannel() { log('channel'); }, async listChannels() { return { channels: [] }; },
      async register() { log('register'); setTimeout(() => listeners.get('registration')?.({ value: 'synthetic-' + 'x'.repeat(40) + ':APA91bSynthetic' }), 20); },
      async unregister() { log('unregister'); },
      addListener(event: string, handler: (data: { value?: string }) => void) { listeners.set(event, handler); return { remove() { listeners.delete(event); } }; },
    },
    Device: { async getInfo() { return { model: 'Synthetic phone', osVersion: '17' }; } },
  } };
};
test.beforeEach(async ({ request }) => { await reset(request); });

test('an ordinary browser makes no device requests and never touches native plugins', async ({ page }) => {
  const seen: string[] = []; page.on('request', request => { if (request.url().includes('/api/admin/devices')) seen.push(request.method()); });
  await page.addInitScript(fakeCapacitor); // Even with a native bridge present, the missing app token keeps everything off.
  await login(page);
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(seen).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __native: string[] }).__native)).toEqual([]);
  await expect(page.getByText(/new version of the app/i)).toHaveCount(0);
});

test('with the app switched off the app page and the download do not exist, even when signed in', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  expect((await page.request.get(`${adminOrigin}/admin/app/download`, { maxRedirects: 0 })).status()).toBe(404);
  expect((await page.request.get(`${adminOrigin}/admin/app`)).status()).toBe(404);
  await page.goto(`${adminOrigin}/admin/notifications`);
  await expect(page.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get the app' })).toHaveCount(0);
});

test.describe('inside the Android app', () => {
  test.use({ userAgent: shellUa });
  test('the token without a native bridge stays inert', async ({ page }) => {
    const seen: string[] = []; page.on('request', request => { if (request.url().includes('/api/admin/devices')) seen.push(request.method()); });
    await login(page);
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(seen).toEqual([]);
  });
  test('with the app switched off on the server, registration is tried once, ends quietly and the admin keeps working', async ({ page }) => {
    const seen: { method: string; status: number }[] = []; const errors: string[] = [];
    page.on('response', response => { if (response.url().includes('/api/admin/devices')) seen.push({ method: response.request().method(), status: response.status() }); });
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(fakeCapacitor);
    await login(page);
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    expect(seen).toEqual([{ method: 'POST', status: 404 }]);
    expect(await page.evaluate(() => (window as unknown as { __native: string[] }).__native)).toEqual(['channel', 'register']);
    expect(errors).toEqual([]);
    await page.goto(adminOrigin + '/admin/orders');
    await expect(page).toHaveURL(/\/admin\/orders/);
    await expect(page.getByText(/new version of the app/i)).toHaveCount(0); // No newer release is known here, so no banner.
  });
});
