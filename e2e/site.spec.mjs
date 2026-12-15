// Read-only аудит https://vallhalla.pp.ua/ (без форм, без записів).
import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { w: 360, h: 800 },
  { w: 390, h: 844 },
  { w: 768, h: 1024 },
  { w: 1024, h: 768 },
  { w: 1440, h: 900 },
  { w: 1920, h: 1080 },
];

// Скільки разів відкривати сторінку: один прохід на вʼюпорт.
async function openPage(page, consoleErrors, failedRequests) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()} — ${req.failure()?.errorText}`));
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push(`HTTP ${res.status()} ${res.request().method()} ${res.url()}`);
  });
  await page.goto('/', { waitUntil: 'load' });
  // Дані підвантажуються JS; чекаємо, поки з'являться рядки курсів або лімітів.
  await page.waitForFunction(() => document.querySelectorAll('#meters .meter-value').length > 0 || document.querySelector('#meters .empty'), null, { timeout: 20_000 });
}

test('головна: заголовки, розділи й версія', async ({ page }) => {
  const consoleErrors = [];
  const failedRequests = [];
  await openPage(page, consoleErrors, failedRequests);

  await expect(page.locator('h1')).toHaveText('Валгалла');
  await expect(page.locator('#limits h2')).toHaveText('Ліміти');
  await expect(page.locator('#rates h2')).toHaveText('Курси');
  await expect(page.locator('#version')).toHaveText(/Версія: [0-9a-f]{7}/);
  expect(failedRequests, 'невдалі мережеві запити (HTTP ≥400 або обрив)').toEqual([]);
  expect(consoleErrors, 'помилки консолі').toEqual([]);
});

test('ліміти: три вимірювання з відсотками', async ({ page }) => {
  await openPage(page, [], []);
  const meters = page.locator('#meters > div');
  await expect(meters).toHaveCount(3);
  const names = await page.locator('#meters .meter-name').allTextContents();
  expect(names).toEqual(['5 годин', 'Тиждень', 'Місяць']);
  for (const v of await page.locator('#meters .meter-value').allTextContents()) {
    expect(v, `значення лімітів: ${v}`).toMatch(/^\d+% використано · \d+% вільно$/);
  }
});

test('курси: USD, EUR, CNY і BTC з курсом', async ({ page }) => {
  await openPage(page, [], []);
  const labels = await page.locator('#rates-body tr td:first-child').allTextContents();
  expect(labels).toEqual(['USD → UAH', 'EUR → UAH', 'CNY → UAH', 'BTC → UAH']);
  for (const v of await page.locator('#rates-body td.num > span:first-child').allTextContents()) {
    expect(v, `курс: ${v}`).toMatch(/₴$/);
  }
});

test('чат: секція видима, бо chat.json має serverId', async ({ page }) => {
  await openPage(page, [], []);
  await expect(page.locator('#chat')).toBeVisible();
});

test('стан після перезавантаження такий самий', async ({ page }) => {
  await openPage(page, [], []);
  const before = await page.locator('#rates-body').innerText();
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const after = await page.locator('#rates-body').innerText();
  expect(after.length).toBeGreaterThan(0);
  expect(before.split('\n')[0]).toBe(after.split('\n')[0]);
});

for (const { w, h } of VIEWPORTS) {
  test(`геометрія ${w}×${h}: без горизонтального скролу і виходу за межі`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await openPage(page, [], []);
    await page.waitForTimeout(800);

    const result = await page.evaluate(() => {
      const docW = document.documentElement.clientWidth;
      const overflowDoc = document.documentElement.scrollWidth - docW;
      const offenders = [];
      for (const el of document.querySelectorAll('main *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (el.closest('[hidden]')) continue;
        if (r.right > docW + 1) {
          offenders.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} right=${Math.round(r.right)}`);
        }
      }
      return { overflowDoc, offenders: offenders.slice(0, 10) };
    });

    expect(result.overflowDoc, 'горизонтальний скрол документа').toBeLessThanOrEqual(0);
    expect(result.offenders, 'елементи за межами екрана').toEqual([]);
  });
}
