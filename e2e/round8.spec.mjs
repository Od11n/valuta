// Раунд 8: доступність через axe-core (локальний пакет, без CDN), теми й розміри.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');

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
const rates = {
  fetchedAt: iso(now),
  source: { fiat: 'NBU', btc: 'CoinGecko' },
  fiat: {
    USD: { rate: 45.33, date: '15.12.2026' },
    EUR: { rate: 48.67, date: '15.12.2026' },
    CNY: { rate: 6.77, date: '15.12.2026' },
  },
  btc: { uah: 2061797, usd: 52645.2 },
};
const history = [
  { t: iso(now - 2 * 86400_000), USD: 44.0, EUR: 47.0, CNY: 6.5, BTC: 2000000 },
  { t: iso(now - 86400_000 - 600_000), USD: 44.5, EUR: 48.9, CNY: 6.77, BTC: 2061797 },
  { t: iso(now), USD: 45.33, EUR: 48.67, CNY: 6.77, BTC: 2061797 },
];

async function setup(page) {
  await page.route('**/data/limits.json', (route) => route.fulfill({ json: limits }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: rates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: history }));
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890', deployedAt: iso(now) } }));
  await page.route('**/chat.json', (route) =>
    route.fulfill({
      json: {
        provider: 'discord',
        serverId: '1580350720987766968',
        channelId: '1580350722313289801',
        invite: 'https://discord.gg/testinvite',
      },
    })
  );
  // Не тягнути WidgetBot з CDN у тесті.
  await page.route('**/@widgetbot/html-embed', (route) => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
  await page.waitForSelector('#chat .chat-link');
}

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

for (const scheme of ['dark', 'light']) {
  for (const vp of [{ w: 1440, h: 900 }, { w: 390, h: 844 }]) {
    test(`axe: ${scheme} ${vp.w}×${vp.h} — без порушень`, async ({ page }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.emulateMedia({ colorScheme: scheme });
      await setup(page);
      await page.addScriptTag({ path: axePath });
      const violations = await page.evaluate(async (tags) => {
        const result = await window.axe.run(document, { runOnly: tags });
        return result.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => n.target),
        }));
      }, AXE_TAGS);
      expect(violations, JSON.stringify(violations)).toEqual([]);
    });
  }
}
