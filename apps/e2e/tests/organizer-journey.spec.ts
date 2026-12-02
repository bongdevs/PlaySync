import { expect, test } from '@playwright/test';
import { password, tokenLinkFor, uniqueUser } from './support';

test('organizer registers, verifies, creates an organization and a tournament', async ({
  page,
}) => {
  const user = uniqueUser();
  const suffix = user.id.slice(-6);

  await test.step('register', async () => {
    await page.goto('/auth/register');
    await page.getByLabel('Display name').fill(user.displayName);
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('.form-notice--success')).toBeVisible();
  });

  await test.step('verify email from Mailpit', async () => {
    await page.goto(await tokenLinkFor(user.email, '/auth/verify-email'));
    await page.getByRole('button', { name: 'Verify email' }).click();
    await expect(page.locator('.form-notice--success')).toBeVisible();
  });

  await test.step('sign in', async () => {
    await page.goto('/auth/login');
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  await test.step('create an organization', async () => {
    await page.getByLabel('Organization name').fill(`E2E Club ${suffix}`);
    await page.getByLabel('URL slug').fill(`e2e-club-${user.id}`);
    await page.getByRole('button', { name: 'Create organization' }).click();
    await expect(page.locator('.form-notice--success')).toContainText('Organization created');
    // The new owner is listed as the organization's first member.
    await expect(page.getByRole('heading', { name: 'No members found' })).toBeHidden();
  });

  await test.step('create a draft cricket tournament', async () => {
    await page.goto('/dashboard/tournaments');
    await page.getByRole('button', { name: 'Create tournament' }).first().click();
    await page.getByLabel('Name', { exact: true }).fill(`E2E Cup ${suffix}`);
    await page.getByLabel('Public slug').fill(`e2e-cup-${user.id}`);
    await page.getByLabel('Sport').selectOption({ label: 'Cricket' });
    await page.getByLabel('Start date and time').fill('2027-01-10T10:00');
    await page.getByLabel('End date and time').fill('2027-01-20T18:00');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page.getByText(`E2E Cup ${suffix}`).first()).toBeVisible();
  });
});
