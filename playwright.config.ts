import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke tests for the main journeys (e2e/*.e2e.ts).
 *
 * Local run: `npm run test:e2e` starts the backend (../fleet-backend, port 5000, using its .env
 * database) and the Vite dev server (port 5173), or reuses them if they are already running.
 * The database needs the seeded accounts from `npm run db:seed` in fleet-backend.
 * Against a deployed environment: set E2E_BASE_URL and no servers are started.
 * The tests create records (a purchase requisition), so never point them at production.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // The Vite dev server compiles each lazy route on first visit per browser context.
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'npm run dev',
          cwd: '../fleet-backend',
          url: 'http://localhost:5000/health/live',
          reuseExistingServer: true,
          timeout: 120_000,
        },
        {
          command: 'npm run dev -- --strictPort',
          url: baseURL,
          reuseExistingServer: true,
          timeout: 120_000,
        },
      ],
});
