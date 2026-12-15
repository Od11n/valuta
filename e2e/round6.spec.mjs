// Раунд 6: порожні та часткові стани курсів (без зовнішніх записів).
import { test, expect } from '@playwright/test';

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

const limits = {
  fetchedAt: iso(now),
  usage: {
    rolling: { percent: 40, resetsAt: iso(now + 3 * 3600_000) },
    weekly: { percent: 72, resetsAt: iso(now + 2 * 86400_000) },
    monthly: { percent: 95, resetsAt: iso(now + 10 * 86400_000) },
  },
};

const ratesPartial = {
  fetchedAt: iso(now),
  source: { fiat: 'NBU', btc: null },
  fiat: { USD: { rate: 45.33, date: '15.12.2026' } },
  btc: null,
};

const history = [
  { t: iso(now - 2 * 86400_000), USD: 44.0 },
  { t: iso(now - 86400_000 - 600_000), USD: 44.5 },
  { t: iso(now), USD: 45.33 },
];

async function setup(page, opts) {
  await page.route('**/data/limits.json', (route) => opts.limits ? route.fulfill({ json: opts.limits }) : route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/data/rates.json', (route) => opts.rates ? route.fulfill({ json: opts.rates }) : route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/data/history.json', (route) => opts.history ? route.fulfill({ json: opts.history }) : route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/version.json', (route) => opts.version ? route.fulfill({ json: opts.version }) : route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: { provider: 'discord', serverId: '' } }));
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('#meters .meter-value').length > 0 || document.querySelector('#meters .empty'), null, { timeout: 20_000 });
}

test('часткові курси: лише USD і без BTC — показується один рядок', async ({ page }) => {
  await setup(page, { limits, rates: ratesPartial, history, version: { commit: 'abcdef1234567890' } });
  const labels = await page.locator('#rates-body td:first-child').allTextContents();
  expect(labels).toEqual(['USD → UAH']);
  await expect(page.locator('#rates-body .delta')).toHaveCount(1);
  await expect(page.locator('#rates-body canvas.chart')).toHaveCount(1);
});

test('порожній стан: до першого збору — заглушки, без падіння', async ({ page }) => {
  await setup(page, {});
  await expect(page.locator('#meters .empty')).toHaveText('Даних ще немає. Перший збір запуститься за розкладом.');
  await expect(page.locator('#rates-body .empty')).toHaveText('Даних ще немає.');
  await expect(page.locator('#limits-stamp')).toHaveText('—');
  await expect(page.locator('#rates-stamp')).toHaveText('—');
  await expect(page.locator('#updated')).toHaveText('—');
  await expect(page.locator('#version')).toHaveText('—');
});
