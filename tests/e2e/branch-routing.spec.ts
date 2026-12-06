import { randomUUID } from 'node:crypto';
import { test, expect, reset, login, confirmClick, streamSettled, adminOrigin, commerceOrigin, productId, customer } from './fixtures';
test.beforeEach(async ({ request }) => { await reset(request); });
const headers = { origin: adminOrigin, 'x-csrf-protection': '1' };
test('an administrator routes orders by area, tests an address and reassigns an order', async ({ page, request }) => {
  test.setTimeout(120000);
  await login(page);
  const ids: string[] = [];
  for (const name of ['Synthetic Alpha', 'Synthetic Bravo']) {
    const workspace = await (await page.request.get(adminOrigin + '/api/admin/auth/branches')).json();
    const id = randomUUID(); ids.push(id);
    const created = await page.request.post(adminOrigin + '/api/admin/auth/branches', { headers, data: { revision: workspace.routing.revision ?? 0, branch: { id, name, enabled: false, areaIds: [] }, login: { username: name.toLowerCase().replace(/\s+/g, '-'), password: 'synthetic-test-password' } } });
    expect(created.ok(), await created.text()).toBeTruthy();
  }
  // Area routing needs every active staff account to belong to a branch (existing rule), so place the fixture's staff user.
  const users = await (await page.request.get(adminOrigin + '/api/admin/auth/users')).json() as { username: string; _id: string }[];
  const staff = users.find(row => row.username === 'synthetic-staff')!;
  const assigned = await page.request.put(adminOrigin + `/api/admin/auth/users/${staff._id}/assignment`, { headers, data: { branchId: ids[0], expectedBranchId: null, reason: 'Synthetic branch setup' } });
  expect(assigned.ok(), await assigned.text()).toBeTruthy();
  await page.goto(adminOrigin + '/admin/branches'); await streamSettled(page);
  await page.getByRole('button', { name: /^Order routing/ }).click();
  for (const box of await page.getByLabel('Receives new orders').all()) await box.check();
  await page.getByText('By area', { exact: true }).click();
  await page.getByLabel('Default branch (fallback)').selectOption({ label: 'Synthetic Alpha' });
  await confirmClick(page, page.getByRole('button', { name: 'Save routing' }));
  await expect(page.getByText('Routing saved. It applies to new orders only.')).toBeVisible();
  const saved = await (await page.request.get(adminOrigin + '/api/admin/auth/order-routing')).json();
  expect([saved.mode, saved.fallbackBranchId]).toEqual(['area', ids[0]]);

  for (const width of [390, 1280]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy(); await page.screenshot({ path: `.verification-results/branch-routing-${width}.png`, fullPage: true }); }
  await page.setViewportSize({ width: 1280, height: 900 });
  // Free delivery inside a circle: one switch, a centre and a radius, saved with the routing settings.
  await page.getByLabel('Offer free delivery inside a radius').check();
  await page.getByLabel('Radius (km)').fill('7');
  await page.getByRole('button', { name: 'Save routing' }).click();
  await expect.poll(async () => (await (await page.request.get(adminOrigin + '/api/admin/auth/branches')).json()).settings.freeRadius).toMatchObject({ enabled: true, radiusKm: 7 });

  const tested = await page.request.post(adminOrigin + '/api/admin/auth/order-routing/preview', { headers, data: { city: 'Nowhere in particular' } });
  expect(tested.ok(), await tested.text()).toBeTruthy();
  expect(await tested.json()).toMatchObject({ branchId: ids[0], rule: 'default' });

  const placed = await request.post(commerceOrigin + '/api/orders', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' }, data: { idempotencyKey: randomUUID(), items: [{ productId, quantity: 1 }], customer: { ...customer, city: 'Nowhere in particular' } } });
  expect(placed.ok(), await placed.text()).toBeTruthy();
  const body = await placed.json();
  const orderId = body.order?._id ?? body._id ?? body.id;
  expect(orderId, JSON.stringify(body)).toBeTruthy();
  await page.goto(adminOrigin + `/admin/orders/${orderId}`); await streamSettled(page);
  await expect(page.getByText('Synthetic Alpha').first()).toBeVisible();
  await page.getByText('Reassign receiving branch', { exact: true }).click();
  await page.getByLabel('New receiving branch').selectOption({ label: 'Synthetic Bravo' });
  await page.getByLabel('Reason').fill('Alpha is closed today');
  await confirmClick(page, page.getByRole('button', { name: /^Reassign/ }).first());
  await expect(page.getByText('Order reassigned to Synthetic Bravo.')).toBeVisible();
});

test('an administrator sets delivery fees by emirate and by place, and works the order queue', async ({ page, request }) => {
  test.setTimeout(120000);
  await login(page);
  await page.goto(adminOrigin + '/admin/branches'); await streamSettled(page);
  await page.getByRole('button', { name: 'Delivery fees' }).click();
  await expect(page.getByText('How customers are charged')).toBeVisible();
  await page.getByLabel('Delivery fee, Ras al-Khaimah').fill('12.5');
  await page.getByLabel('Add a place').fill('Al Hamra Free Zone');
  await page.getByRole('button', { name: 'Al Hamra Free Zone' }).first().click();
  await page.getByLabel('Fee (AED)', { exact: true }).first().fill('30');
  await page.screenshot({ path: '.verification-results/delivery-fees-1280.png', fullPage: true });
  await page.getByRole('button', { name: 'Save delivery fees' }).click();
  await expect(page.getByText('Delivery fees saved').first()).toBeVisible();
  const policy = await (await page.request.get(adminOrigin + '/api/growth/admin/delivery')).json();
  expect(policy.data.areaFees).toHaveLength(1);
  expect(policy.data.areaFees[0].feeMinor).toBe(3000);
  // The quote a customer sees uses the place fee, and the order records it.
  const areaCity = 'Al Hamra Free Zone';
  const quote = await request.post(commerceOrigin + '/api/orders/quote', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' }, data: { items: [{ productId, quantity: 1 }], customer: { ...customer, city: areaCity } } });
  expect(quote.ok(), await quote.text()).toBeTruthy();
  expect((await quote.json()).deliveryFeeMinor).toBe(3000);
  const placed = await request.post(commerceOrigin + '/api/orders', { headers: { origin: commerceOrigin, 'x-csrf-protection': '1' }, data: { idempotencyKey: randomUUID(), items: [{ productId, quantity: 1 }], customer: { ...customer, city: areaCity } } });
  expect(placed.ok(), await placed.text()).toBeTruthy();
  // Queue: tiles with counts, search by order number, never anything outside scope.
  await page.goto(adminOrigin + '/admin/orders'); await streamSettled(page);
  await expect(page.getByRole('navigation', { name: 'Order queues' })).toBeVisible();
  await page.screenshot({ path: '.verification-results/orders-queue-1280.png', fullPage: true });
  await page.getByRole('link', { name: 'Open order' }).first().click(); await streamSettled(page);
  await expect(page.getByText('Place rate')).toBeVisible();
  await expect(page.getByText('AED 30.00').first()).toBeVisible();
  await page.screenshot({ path: '.verification-results/order-detail-1280.png', fullPage: true });
  await page.goBack(); await streamSettled(page);
  expect(await (await page.request.get(adminOrigin + '/api/admin/orders/counts')).json()).toMatchObject({ pending: 1, confirmed: 0, packed: 0, dispatched: 0 });
  await expect(page.getByRole('link', { name: /To confirm/ })).toContainText('1');
  await page.getByLabel('Find an order').fill('999999999');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No orders in this view')).toBeVisible();
  for (const width of [390, 1280]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy(); }
});
