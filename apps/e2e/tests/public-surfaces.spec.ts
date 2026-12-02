import { expect, test } from '@playwright/test';
import { urls } from '../playwright.config';

test('scorer asks signed-out visitors to sign in', async ({ page }) => {
  await page.goto(urls.scorer);
  await expect(page.getByRole('heading', { name: 'Your matches' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sign in to score' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    `${urls.web}/auth/login`,
  );
});

test('unsubscribe page refuses an incomplete link', async ({ page }) => {
  await page.goto('/unsubscribe');
  await expect(page.locator('.form-notice[role="alert"]')).toContainText('incomplete');
  await expect(page.getByRole('button', { name: 'Unsubscribe' })).toBeDisabled();
});

test('unsubscribe page reports a forged token', async ({ page }) => {
  await page.goto('/unsubscribe?token=forged.token-value');
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.locator('.form-notice[role="alert"]')).toContainText('invalid');
});

test('OBS overlay shell renders a transparent page', async ({ page }) => {
  await page.goto(urls.overlay);
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(['rgba(0, 0, 0, 0)', 'transparent']).toContain(background);
});

test('dashboard sends signed-out visitors to sign in', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/auth\/login/);
});
