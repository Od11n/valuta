// Раунд 7: клієнт не перечитує важку історію, поки не змінився rates.fetchedAt.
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

const history = [
  { t: iso(now - 2 * 86400_000), USD: 44.0, EUR: 47.0, CNY: 6.5, BTC: 2000000 },
  { t: iso(now - 86400_000 - 600_000), USD: 44.5, EUR: 48.9, CNY: 6.77, BTC: 2061797 },
  { t: iso(now), USD: 45.33, EUR: 48.67, CNY: 6.77, BTC: 2061797 },
];

test('history.json не перечитується щохвилини, поки fetchedAt не змінився', async ({ page }) => {
  let ratesStamp = iso(now);
  let historyCalls = 0;
  let ratesCalls = 0;

  await page.route('**/data/limits.json', (route) => route.fulfill({ json: limits }));
  await page.route('**/data/rates.json', (route) => {
    ratesCalls += 1;
    return route.fulfill({
      json: {
        fetchedAt: ratesStamp,
        source: { fiat: 'NBU', btc: 'CoinGecko' },
        fiat: {
          USD: { rate: 45.33, date: '15.12.2026' },
          EUR: { rate: 48.67, date: '15.12.2026' },
          CNY: { rate: 6.77, date: '15.12.2026' },
        },
        btc: { uah: 2061797, usd: 52645.2 },
      },
    });
  });
  await page.route('**/data/history.json', (route) => {
    historyCalls += 1;
    return route.fulfill({ json: history });
  });
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890', deployedAt: iso(now) } }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: { provider: 'discord', serverId: '' } }));

  await page.clock.install();
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#rates-body td:first-child');
  await expect.poll(() => historyCalls, { timeout: 5000 }).toBe(1);
  expect(ratesCalls).toBe(1);

  // 61 с по тому: ліміти/курси перечитані, історія — ні (fetchedAt той самий).
  await page.clock.fastForward(61_000);
  await page.waitForTimeout(400);
  expect(ratesCalls, 'rates перечитано').toBe(2);
  expect(historyCalls, 'history не перечитано, бо fetchedAt не змінився').toBe(1);
  await expect(page.locator('#rates-body canvas.chart')).toHaveCount(4);

  // Новий збір (новий fetchedAt) — історія перечитується.
  ratesStamp = iso(now + 15 * 60_000);
  await page.clock.fastForward(61_000);
  await page.waitForTimeout(400);
  await expect.poll(() => historyCalls, { timeout: 5000 }).toBe(2);
  await expect(page.locator('#rates-body canvas.chart')).toHaveCount(4);
});
