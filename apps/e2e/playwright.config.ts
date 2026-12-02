import { defineConfig, devices } from '@playwright/test';

/**
 * Browser journeys against an already running local stack (`pnpm dev`, or the production
 * builds CI starts). URLs follow the same defaults as `.env.example`.
 */
export const urls = {
  web: process.env.E2E_WEB_URL ?? 'http://localhost:3000',
  scorer: process.env.E2E_SCORER_URL ?? 'http://localhost:3001',
  overlay: process.env.E2E_OVERLAY_URL ?? 'http://localhost:3002',
  api: process.env.E2E_API_URL ?? 'http://localhost:4000',
  mailpit: process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025',
};

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: urls.web,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
});
