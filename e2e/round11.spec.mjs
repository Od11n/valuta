// Раунд 11: мережева помилка ≠ «даних ще немає».
import { test, expect } from '@playwright/test';

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

const okRates = {
  fetchedAt: iso(now),
  fiat: { USD: { rate: 45.33, date: '16.12.2026' } },
  btc: null,
};
const okLimits = {
  fetchedAt: iso(now),
  usage: { rolling: { percent: 40, resetsAt: iso(now + 3 * 3600_000) } },
};

async function common(page) {
  await page.route('**/version.json', (route) => route.fulfill({ json: { commit: 'abcdef1234567890' } }));
  await page.route('**/chat.json', (route) => route.fulfill({ json: { provider: 'discord', serverId: '' } }));
}

test('мережевий збій показує повідомлення про помилку, а не «Даних ще немає»', async ({ page }) => {
  await common(page);
  await page.route('**/data/limits.json', (route) => route.abort('failed'));
  await page.route('**/data/rates.json', (route) => route.abort('failed'));
  await page.route('**/data/history.json', (route) => route.abort('failed'));

  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .empty');
  const limits = await page.locator('#meters .empty').innerText();
  expect(limits, `ліміти: ${limits}`).toMatch(/Не вдалося завантажити/);
  expect(limits, `ліміти: ${limits}`).not.toMatch(/Даних ще немає/);
  const rates = await page.locator('#rates-body .empty').innerText();
  expect(rates, `курси: ${rates}`).toMatch(/Не вдалося завантажити/);
  expect(rates, `курси: ${rates}`).not.toMatch(/Даних ще немає/);
});

test('часткова помилка: 500 на лімітах не ховає курси', async ({ page }) => {
  await common(page);
  await page.route('**/data/limits.json', (route) => route.fulfill({ status: 500, body: 'error' }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: okRates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: [] }));

  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#rates-body td:first-child');
  await expect(page.locator('#rates-body td:first-child').first()).toHaveText('USD → UAH');
  const limits = await page.locator('#meters .empty').innerText();
  expect(limits, `ліміти: ${limits}`).toMatch(/Не вдалося завантажити/);
});

test('404 (даних ще немає) лишає старе повідомлення', async ({ page }) => {
  await common(page);
  await page.route('**/data/limits.json', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/data/history.json', (route) => route.fulfill({ status: 404, body: 'not found' }));

  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .empty');
  await expect(page.locator('#meters .empty')).toHaveText('Даних ще немає. Перший збір запуститься за розкладом.');
  await expect(page.locator('#rates-body .empty')).toHaveText('Даних ще немає.');
});

// ок(limits) використовується для перевірки, що повний успіх не показує помилку
test('успішне завантаження не показує повідомлень про помилку', async ({ page }) => {
  await common(page);
  await page.route('**/data/limits.json', (route) => route.fulfill({ json: okLimits }));
  await page.route('**/data/rates.json', (route) => route.fulfill({ json: okRates }));
  await page.route('**/data/history.json', (route) => route.fulfill({ json: [] }));
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('#meters .meter-value');
  await expect(page.locator('#rates-body td:first-child').first()).toHaveText('USD → UAH');
  await expect(page.locator('.empty')).toHaveCount(0);
});
