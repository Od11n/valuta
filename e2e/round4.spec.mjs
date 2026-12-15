// Раунд 4: крайні значення, велика історія, доступність посилання чату.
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

async function setup(page, d = data(), chat = { provider: 'discord', serverId: '' }) {
  await page.route('**/data/limits.json', (route) => route.fulfill({ json: d.limits }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: d.rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: d.history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890', deployedAt: iso(now) } }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: chat }));
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('#meters .meter-value').length > 0 || document.querySelector('#meters .empty'), null, { timeout: 20_000 });
}

test('великі числа курсів не ламають верстку на 360×800', async ({ page }) => {
  const d = data();
  d.rates.fiat.USD = { rate: 1234567890123.45, date: '15.12.2026' };
  d.rates.btc = { uah: 987654321098.76, usd: 1 };
  await page.setViewportSize({ width: 360, height: 800 });
  await setup(page, d);
  await page.waitForTimeout(600);
  const res = await page.evaluate(() => {
    const docW = document.documentElement.clientWidth;
    const overflowDoc = document.documentElement.scrollWidth - docW;
    const offenders = [];
    for (const el of document.querySelectorAll('main *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest('[hidden]')) continue;
      if (r.right > docW + 1) offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right=${Math.round(r.right)}`);
    }
    return { overflowDoc, offenders: offenders.slice(0, 8) };
  });
  expect(res.overflowDoc, 'горизонтальний скрол документа').toBeLessThanOrEqual(0);
  expect(res.offenders, 'елементи за межами екрана').toEqual([]);
});

test('історія 6000 точок і порожній usage не ламають сторінку', async ({ page }) => {
  const d = data();
  d.limits.usage = {};
  const start = now - 7 * 86400_000;
  d.history = Array.from({ length: 6000 }, (_, i) => {
    const t = iso(start + Math.round((i * 7 * 86400_000) / 5999));
    const v = 44 + Math.sin(i / 50) * 1.5;
    return { t, USD: v, EUR: v + 2, CNY: v / 7, BTC: 2000000 + i * 10 };
  });
  await setup(page, d);
  const values = await page.locator('#meters .meter-value').allTextContents();
  expect(values).toEqual(['—', '—', '—']);
  await expect(page.locator('#rates-body canvas.chart')).toHaveCount(4);
  await expect(page.locator('#rates-body .delta').first()).toBeVisible();
  const t0 = Date.now();
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#rates-body canvas.chart');
  expect(Date.now() - t0, 'час повторного завантаження з 6000 точками').toBeLessThan(10_000);
});

test('чат: посилання з invite фокусується з клавіатури і має видимий фокус', async ({ page }) => {
  await setup(page, data(), {
    provider: 'discord',
    serverId: '1580350720987766968',
    channelId: '1580350722313289801',
    invite: 'https://discord.gg/testinvite',
  });
  const link = page.locator('#chat .chat-link');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('href', 'https://discord.gg/testinvite');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toBeVisible();

  // Tab до посилання (над ним може бути віджет або нічого).
  let focused = false;
  for (let i = 0; i < 20 && !focused; i += 1) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement?.classList?.contains('chat-link') === true);
  }
  expect(focused, 'посилання чату отримує фокус через Tab').toBe(true);
  const outline = await page.evaluate(() => {
    const el = document.querySelector('#chat .chat-link');
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: cs.outlineWidth, shadow: cs.boxShadow };
  });
  const visible = (outline.style !== 'none' && outline.width !== '0px') || outline.shadow !== 'none';
  expect(visible, `видимий фокус: ${JSON.stringify(outline)}`).toBe(true);
});

test('завислий запит не блокує решту даних назавжди', async ({ page }) => {
  const d = data();
  // limits.json — ніколи не відповідає
  await page.route('**/data/limits.json', () => {});
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: d.rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: d.history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890', deployedAt: iso(now) } }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: { provider: 'discord', serverId: '' } }));
  await page.goto('/', { waitUntil: 'load' });
  await expect(page.locator('#rates-body td:first-child').first(), 'курси мають зʼявитись, навіть якщо ліміти зависли').toHaveText('USD → UAH', { timeout: 12_000 });
});

test('напрямок показується не лише кольором', async ({ page }) => {
  await setup(page);
  const deltas = await page.locator('#rates-body .delta').allTextContents();
  expect(deltas.length).toBeGreaterThan(0);
  for (const t of deltas) {
    expect(t, `підпис напрямку: ${t}`).toMatch(/^(▲|▼) [+−]?\d+\.\d{2}%$|^без змін$/);
  }
});
