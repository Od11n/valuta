// Playwright: read-only перевірки публічного сайту. Без форм і без записів.
// Браузер — встановлений Chrome (без завантаження Chromium у C:).
import { defineConfig } from '@playwright/test';

const baseURL = process.env.SITE_URL || 'https://vallhalla.pp.ua/';

export default defineConfig({
  testDir: './e2e',
  outputDir: './.qa/out/test-results',
  timeout: 60_000,
  retries: 0,
  workers: 2, // обмеження навантаження (§13)
  reporter: [['list'], ['json', { outputFile: './.qa/out/report.json' }]],
  use: {
    baseURL,
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
