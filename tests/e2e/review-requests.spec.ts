import { test, expect, reset, login, streamSettled, adminOrigin } from './fixtures';
test.beforeEach(async ({ request }) => { await reset(request); });

test('an administrator sets a branch review link and turns Google review requests on', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await login(page); await page.goto(adminOrigin + '/admin/branches'); await streamSettled(page);
  await page.getByRole('button', { name: 'Create branch', exact: true }).click();
  await page.getByLabel('Branch name', { exact: true }).fill('Synthetic Reviews');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-test-password');
  await page.getByLabel('Search areas').fill('Adhan'); await page.getByRole('checkbox', { name: /Adhan/ }).first().check();
  await page.getByRole('button', { name: 'Create branch', exact: true }).click();
  await expect(page.getByText('Branch and store login created.').first()).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Google review requests' })).toBeVisible();
  const link = page.getByLabel('Review link for this branch');
  await link.fill('https://www.google.com/maps?cid=123');
  await page.getByRole('button', { name: 'Save review settings' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Ask for reviews' })).toBeVisible();
  await link.fill('https://g.page/r/synthetic-reviews/review');
  await page.getByLabel('Name on Google, if different').fill('Synthetic Care Pharmacy');
  await page.getByText(/Review requests for all branches/).click();
  await page.getByRole('checkbox', { name: 'Ask customers for a Google review the day after dispatch' }).check();
  await page.getByRole('button', { name: 'Save review settings' }).click();
  await expect(page.getByText('Saved. Customers are asked for a review the day after their order is dispatched.').first()).toBeVisible();

  const saved = await (await page.request.get(adminOrigin + '/api/admin/review-requests')).json();
  expect(saved.enabled).toBe(true); expect(saved.enabledAt).toBeTruthy();
  expect(saved.branches).toEqual([expect.objectContaining({ url: 'https://g.page/r/synthetic-reviews/review', googleName: 'Synthetic Care Pharmacy' })]);
  await page.reload(); await streamSettled(page);
  await expect(page.getByLabel('Review link for this branch')).toHaveValue('https://g.page/r/synthetic-reviews/review');
  await expect(page.getByText(/Review requests for all branches: on/)).toBeVisible();
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    if (width === 390 || width === 1280) { const heading = page.getByRole('heading', { name: 'Google review requests' }); await heading.scrollIntoViewIfNeeded(); const box = (await heading.boundingBox())!;
      await page.screenshot({ path: `.verification-results/review-requests-${width}.png`, clip: { x: 0, y: Math.max(0, box.y - 24), width, height: 640 } }); }
  }
  expect(errors).toEqual([]);
});
