import { expect, test } from '@playwright/test';
import { urls } from '../playwright.config';

test('scorer match picker fits a phone screen without horizontal scrolling', async ({ page }) => {
  await page.goto(urls.scorer);
  await expect(page.getByRole('heading', { name: 'Your matches' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
