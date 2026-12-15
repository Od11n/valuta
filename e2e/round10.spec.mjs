// Раунд 10: індикація завантаження та countdown для скидання < 1 хв.
import { test, expect } from '@playwright/test';

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

function data(rollingInMs = 3 * 3600_000) {
  return {
    limits: {
      fetchedAt: iso(now),
      usage: {
        rolling: { percent: 40, resetsAt: iso(now + rollingInMs) },
        weekly: { percent: 72, resetsAt: iso(now + 2 * 86400_000) },
        monthly: { percent: 95, resetsAt: iso(now + 10 * 86400_000) },
      },
    },
    rates: {
      fetchedAt: iso(now),
      fiat: {
        USD: { rate: 45.33, date: '16.12.2026' },
        EUR: { rate: 48.67, date: '16.12.2026' },
        CNY: { rate: 6.77, date: '16.12.2026' },
      },
      btc: { uah: 2061797 },
    },
    history: [
      { t: iso(now - 2 * 86400_000), USD: 44.0, EUR: 47.0, CNY: 6.5, BTC: 2000000 },
      { t: iso(now - 86400_000 - 600_000), USD: 44.5, EUR: 48.9, CNY: 6.77, BTC: 2061797 },
      { t: iso(now), USD: 45.33, EUR: 48.67, CNY: 6.77, BTC: 2061797 },
    ],
  };
}

test('під час завантаження даних видно «Завантаження…», а не порожні блоки', async ({ page }) => {
  const d = data();
  const delayed = async (route, json) => {
    await new Promise((r) => setTimeout(r, 700));
    await route.fulfill({ json });
  };
  await page.route('**/data/limits.json', (route) => delayed(route, d.limits));
  await page.route('**/data/rates.json', (route) => delayed(route, d.rates));
  await page.route('**/data/history.json', (route) => delayed(route, d.history));
  await page.route('**/version.json', (route) => delayed(route, { commit: 'abcdef1234567890' }));
  await page.route('**/chat.json', (route) => delayed(route, { provider: 'discord', serverId: '' }));

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#meters .loading'), 'індикатор у лімітах').toBeVisible();
  await expect(page.locator('#meters .loading')).toHaveText(/Завантаження/);
  await expect(page.locator('#rates-body .loading'), 'індикатор у курсах').toBeVisible();
  await expect(page.locator('#rates-body .loading')).toHaveText(/Завантаження/);

  await page.waitForSelector('#meters .meter-value');
  await expect(page.locator('#meters .loading')).toHaveCount(0);
  await expect(page.locator('#rates-body .loading')).toHaveCount(0);
});

test('скидання менш ніж за хвилину показується як «<1 хв», а не «0 хв»', async ({ page }) => {
  const d = data(30_000);
  await page.route('**/data/limits.json', (route) => route.fulfill({ json: d.limits }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: d.rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: d.history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890' } }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: { provider: 'discord', serverId: '' } }));

  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
  const sub = await page.locator('#meters .meter-sub').first().innerText();
  expect(sub, `підпис: ${sub}`).toContain('<1 хв');
  expect(sub, `підпис: ${sub}`).not.toContain('через 0 хв');
  const next = await page.locator('#next-reset').innerText();
  expect(next, `найближче скидання: ${next}`).toContain('<1 хв');
});
