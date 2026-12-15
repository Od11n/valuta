// Раунд 3: a11y графіків, крайні значення лімітів, базова семантика.
import { test, expect } from '@playwright/test';

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

function data() {
  return {
    limits: {
      fetchedAt: iso(now),
      usage: {
        rolling: { percent: 40, resetsAt: iso(now + 3 * 3600_000) },
        weekly: { percent: 72, resetsAt: iso(now + 2 * 86400_000) },
        monthly: { percent: 95, resetsAt: iso(now + 10 * 86400_000) },
      },
    },
    rates: {
      fetchedAt: iso(now),
      source: { fiat: 'NBU', btc: 'CoinGecko' },
      fiat: {
        USD: { rate: 45.33, date: '15.12.2026' },
        EUR: { rate: 48.67, date: '15.12.2026' },
        CNY: { rate: 6.77, date: '15.12.2026' },
      },
      btc: { uah: 2061797, usd: 52645.2 },
    },
    history: [
      { t: iso(now - 2 * 86400_000), USD: 44.0, EUR: 47.0, CNY: 6.5, BTC: 2000000 },
      { t: iso(now - 86400_000 - 600_000), USD: 44.5, EUR: 48.9, CNY: 6.77, BTC: 2061797 },
      { t: iso(now), USD: 45.33, EUR: 48.67, CNY: 6.77, BTC: 2061797 },
    ],
  };
}

async function setup(page, d = data()) {
  await page.route('**/data/limits.json', (route) => route.fulfill({ json: d.limits }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: d.rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: d.history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890', deployedAt: iso(now) } }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: { provider: 'discord', serverId: '' } }));
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
}

test('графіки мають роль img і доступне імʼя', async ({ page }) => {
  await setup(page);
  const canvases = page.locator('#rates-body canvas.chart');
  await expect(canvases).toHaveCount(4);
  for (let i = 0; i < 4; i += 1) {
    const c = canvases.nth(i);
    await expect(c, `графік #${i}`).toHaveAttribute('role', 'img');
    await expect(c, `графік #${i}`).toHaveAttribute('aria-label', /Графік [A-Z]{3} → UAH за 7 днів: .+ ₴/);
  }
});

test('відсутній або нечисловий percent показується як «—», а не 0%', async ({ page }) => {
  const d = data();
  d.limits.usage.rolling.percent = null;
  d.limits.usage.weekly.percent = '';
  d.limits.usage.monthly.percent = -5;
  await setup(page, d);

  const values = page.locator('#meters .meter-value');
  await expect(values.nth(0), 'rolling percent=null').toHaveText('—');
  await expect(values.nth(1), 'weekly percent=""').toHaveText('—');
  await expect(values.nth(2), 'monthly percent=-5').toHaveText('0% використано · 100% вільно');
});

test('семантика: один h1, h2 у секціях, заголовки таблиці з scope', async ({ page }) => {
  await setup(page);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('Валгалла');
  const h2 = await page.locator('h2:visible').allTextContents();
  expect(h2).toEqual(['Ліміти', 'Курси']);
  const scopes = await page.locator('table.rates thead th').evaluateAll((els) => els.map((e) => e.getAttribute('scope')));
  expect(scopes).toEqual(['col', 'col', 'col']);
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
});
