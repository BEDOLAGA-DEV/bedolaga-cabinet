import { defineConfig, devices } from '@playwright/test';

// UI-смоук кабинета против стенда E2E бота (`make e2e` в репозитории бота).
// Без стенда (нет E2E_STAND_FILE) тесты пропускаются — см. e2e/support/stand.ts.
const artifacts = process.env.E2E_ARTIFACTS_DIR;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  forbidOnly: true,
  outputDir: artifacts ? `${artifacts}/test-results` : 'test-results',
  reporter: [
    ['list'],
    [
      'html',
      { outputFolder: artifacts ? `${artifacts}/report` : 'playwright-report', open: 'never' },
    ],
    ['junit', { outputFile: artifacts ? `${artifacts}/junit.xml` : 'test-results/junit.xml' }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:47173',
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
