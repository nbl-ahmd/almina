import { expect, test } from '@playwright/test';

test('the stop link in a review email explains itself and confirms the address will not be asked again', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`/unsubscribe?for=reviews&token=${'A'.repeat(43)}`);
  await expect(page.getByRole('heading', { name: 'Stop review requests' })).toBeVisible();
  await expect(page.getByText('We will not ask this email address for Google reviews again.')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await page.getByRole('button', { name: 'Stop review requests' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Review requests stopped.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop review requests' })).toBeDisabled();
  // A reminder link keeps its own wording.
  await page.goto(`/unsubscribe?token=${'A'.repeat(43)}`);
  await expect(page.getByRole('heading', { name: 'Cancel this reminder' })).toBeVisible();
  expect(errors).toEqual([]);
});
