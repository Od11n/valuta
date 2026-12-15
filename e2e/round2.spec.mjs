// Раунд 2: теми, контраст, збій API, минулі дати, скриншоти для AI-аналізу.
// Усе read-only: дані мок-яться через route у браузері, на прод нічого не пишеться.
import { test, expect } from '@playwright/test';

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

function mockData() {
  return {
    limits: {
      fetchedAt: iso(now),
      usage: {
        rolling: { percent: 40, resetsAt: iso(now + 3 * 3600_000) },
        weekly: { percent: 72, resetsAt: iso(now + 2 * 86400_000), status: 'ok' },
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
    version: { commit: 'abcdef1234567890', deployedAt: iso(now) },
    chat: { provider: 'discord', serverId: '' },
  };
}

// Мок усіх даних; chat прихований, щоб не тягнути WidgetBot з CDN.
async function mockSite(page, data = mockData(), overrides = {}) {
  await page.route('**/data/limits.json', (route) =>
    overrides.limits ? overrides.limits(route) : route.fulfill({ json: data.limits })
  );
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: data.rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: data.history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: data.version }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: data.chat }));
}

const ratio = (a, b) => {
  const la = a, lb = b;
  return la > lb ? (la + 0.05) / (lb + 0.05) : (lb + 0.05) / (la + 0.05);
};

test('контраст токенів: темна і світла тема (WCAG AA)', async ({ page }) => {
  await mockSite(page);
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');

  for (const scheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(150);
    const res = await page.evaluate(() => {
      const parse = (hex) => {
        const h = hex.trim().replace('#', '');
        const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
        return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
      };
      const lum = (rgb) => {
        const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const cs = getComputedStyle(document.documentElement);
      const tok = (n) => cs.getPropertyValue(n).trim();
      const cardL = lum(parse(tok('--card')));
      const bgL = lum(parse(tok('--bg')));
      const lineL = lum(parse(tok('--line')));
      const cr = (a, b) => {
        const hi = Math.max(a, b), lo = Math.min(a, b);
        return (hi + 0.05) / (lo + 0.05);
      };
      const out = {};
      for (const t of ['--text', '--muted', '--ok', '--bad']) {
        const l = lum(parse(tok(t)));
        out[t] = { card: +cr(l, cardL).toFixed(2), bg: +cr(l, bgL).toFixed(2) };
      }
      out['--warn'] = { line: +cr(lum(parse(tok('--warn'))), lineL).toFixed(2) };
      return { tokens: out, colors: { ok: tok('--ok'), bad: tok('--bad') } };
    });

    for (const t of ['--text', '--muted']) {
      expect(res.tokens[t].card, `${scheme} ${t} на --card`).toBeGreaterThanOrEqual(4.5);
      expect(res.tokens[t].bg, `${scheme} ${t} на --bg`).toBeGreaterThanOrEqual(4.5);
    }
    for (const t of ['--ok', '--bad']) {
      expect(res.tokens[t].card, `${scheme} ${t} на --card`).toBeGreaterThanOrEqual(4.5);
    }
    expect(res.tokens['--warn'].line, `${scheme} --warn на --line`).toBeGreaterThanOrEqual(3);
  }
});

test('транзієнтна мережева помилка не стирає останні дані', async ({ page }) => {
  let failLimits = false;
  let failRates = false;
  await mockSite(page, mockData(), {
    limits: (route) => (failLimits ? route.abort('failed') : route.fulfill({ json: mockData().limits })),
  });
  // rates робимо керованим окремо
  await page.unroute('**/data/rates.json');
  await page.route('**/data/rates.json', (route) =>
    failRates ? route.abort('failed') : route.fulfill({ json: mockData().rates })
  );

  await page.clock.install();
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
  await expect(page.locator('#meters .meter-value').first()).toContainText('40% використано');
  await expect(page.locator('#rates-body td:first-child').first()).toHaveText('USD → UAH');

  failLimits = true;
  failRates = true;
  await page.clock.fastForward(61_000);
  await page.waitForTimeout(500);

  await expect(page.locator('#meters .meter-value').first(), 'ліміти після збою').toContainText('40% використано');
  await expect(page.locator('#meters .empty')).toHaveCount(0);
  await expect(page.locator('#rates-body td:first-child').first(), 'курси після збою').toHaveText('USD → UAH');
  await expect(page.locator('#rates-body .empty')).toHaveCount(0);
});

test('минулий час скидання не показується як «ось-ось»', async ({ page }) => {
  const data = mockData();
  data.limits.usage.rolling.resetsAt = iso(now - 3600_000);
  await mockSite(page, data);
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
  const sub = await page.locator('#meters .meter-sub').first().innerText();
  expect(sub, `підпис: ${sub}`).not.toContain('ось-ось');
});

test('чат: invite порожній — посилання не створюється', async ({ page }) => {
  await page.route('**/chat.json', (route) =>
    route.fulfill({ json: { provider: 'discord', serverId: '1580350720987766968', channelId: '1580350722313289801', invite: '' } })
  );
  await page.route('**/data/limits.json', (route) => route.fulfill({ json: mockData().limits }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: mockData().rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: mockData().history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: mockData().version }));
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
  await expect(page.locator('#chat')).toBeVisible();
  await expect(page.locator('#chat .chat-link')).toHaveCount(0);
});

test('скриншоти: темна і світла тема, 1440×900 і 390×844', async ({ page }, testInfo) => {
  await mockSite(page);
  for (const scheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const vp of [{ w: 1440, h: 900 }, { w: 390, h: 844 }]) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.goto('/', { waitUntil: 'load' });
      await page.waitForSelector('#meters .meter-value');
      await page.waitForTimeout(700);
      const file = testInfo.outputPath(`shot-${scheme}-${vp.w}x${vp.h}.png`);
      await page.screenshot({ path: file, fullPage: true });
      testInfo.attachments.push({ name: `shot-${scheme}-${vp.w}x${vp.h}`, path: file, contentType: 'image/png' });
    }
  }
});
