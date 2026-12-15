#!/usr/bin/env node
// Збирає ліміти OpenCode Go, курси НБУ та біткоїн у JSON для статичного сайту.
// Запускається cron-конвеєром Woodpecker; ключ приходить із секрета.
import { writeFile, rename, readFile, mkdir, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DATA_DIR = process.env.DATA_DIR || '/var/www/vallhalla/data';
const HISTORY_LIMIT = 5000;
const TIMEOUT_MS = 15_000;

async function getJson(url, init = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.json();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

async function doWriteJson(target, value) {
  // Унікальний tmp: конкурентні запуски cron не мають перетирати/красти файл один у одного.
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
    await rename(tmp, target);
  } catch (error) {
    await unlink(tmp).catch(() => {});
    throw error;
  }
}

const writeQueues = new Map();

export function writeJson(name, value) {
  const target = join(DATA_DIR, name);
  // Серіалізуємо записи в один файл у межах процесу: паралельні rename до тієї ж
  // цілі на Windows дають EPERM. Між процесами захищає унікальний tmp.
  const prev = writeQueues.get(target) || Promise.resolve();
  const next = prev.then(
    () => doWriteJson(target, value),
    () => doWriteJson(target, value)
  );
  writeQueues.set(target, next.then(() => {}, () => {}));
  return next;
}

export function parseHistory(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`history.json пошкоджено: ${error.message}`);
  }
  if (!Array.isArray(parsed)) throw new Error('history.json має бути масивом');
  return parsed;
}

async function readHistory() {
  let raw;
  try {
    raw = await readFile(join(DATA_DIR, 'history.json'), 'utf8');
  } catch (error) {
    // Немає файлу — перший збір, можна почати з порожньої історії.
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  // Пошкоджений файл не перезаписуємо: краще лишити старі точки, ніж стерти історію.
  return parseHistory(raw);
}

export async function recordHistory(rates) {
  const history = await readHistory();
  const point = { t: rates.fetchedAt };
  if (rates.fiat.USD) point.USD = rates.fiat.USD.rate;
  if (rates.fiat.EUR) point.EUR = rates.fiat.EUR.rate;
  if (rates.fiat.CNY) point.CNY = rates.fiat.CNY.rate;
  if (rates.btc?.uah) point.BTC = rates.btc.uah;

  // Точка на кожен збір: криві на сайті мають із чого малюватись.
  history.push(point);
  await writeJson('history.json', history.slice(-HISTORY_LIMIT));
  return history;
}

export async function collectLimits() {
  const key = process.env.OPENCODE_API_KEY;
  if (!key) throw new Error('OPENCODE_API_KEY не заданий');

  const body = await getJson('https://opencode.ai/inference/go/v1/usage', {
    headers: { Authorization: `Bearer ${key}` },
  });

  if (!body?.usage || typeof body.usage !== 'object' || Array.isArray(body.usage)) {
    throw new Error('несподівана відповідь usage');
  }

  return { fetchedAt: new Date().toISOString(), usage: body.usage };
}

export function pickFiat(rows, code) {
  if (!Array.isArray(rows)) return null;
  const row = rows.find((r) => r?.cc === code);
  if (!row) return null;
  const rate = Number(row.rate);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return { rate, date: row.exchangedate };
}

export async function collectRates() {
  const nbu = await getJson('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json');
  if (!Array.isArray(nbu)) throw new Error('несподівана відповідь НБУ');
  const fiat = {};
  for (const code of ['USD', 'EUR', 'CNY']) {
    const row = pickFiat(nbu, code);
    if (row) fiat[code] = row;
  }
  if (Object.keys(fiat).length === 0) throw new Error('НБУ не повернув курсів USD/EUR/CNY');

  let btc = null;
  try {
    const price = await getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=uah,usd');
    const uah = Number(price?.bitcoin?.uah);
    const usd = Number(price?.bitcoin?.usd);
    if (Number.isFinite(uah) && uah > 0) {
      btc = { uah, usd: Number.isFinite(usd) && usd > 0 ? usd : null };
    }
  } catch (error) {
    console.warn('BTC недоступний:', error.message);
  }

  return {
    fetchedAt: new Date().toISOString(),
    source: { fiat: 'NBU', btc: btc ? 'CoinGecko' : null },
    fiat,
    btc,
  };
}

async function main() {
  await mkdir(dirname(join(DATA_DIR, 'x')), { recursive: true });

  let failures = 0;

  try {
    const limits = await collectLimits();
    await writeJson('limits.json', limits);
    console.log('limits.json:', JSON.stringify(limits.usage));
  } catch (error) {
    failures += 1;
    console.error('Ліміти не зібрано:', error.message);
  }

  try {
    const rates = await collectRates();
    await writeJson('rates.json', rates);

    const history = await recordHistory(rates);
    console.log('rates.json:', JSON.stringify(rates.fiat), 'btc:', Boolean(rates.btc));
    console.log(`history.json: ${history.length} точок`);
  } catch (error) {
    failures += 1;
    console.error('Курси не зібрано:', error.message);
  }

  if (failures === 2) {
    console.error('Обидва джерела недоступні — лишаю попередні дані.');
    process.exit(1);
  }
}

// Запускаємо main() лише коли файл виконують як скрипт, а не імпортують у тестах.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('Помилка збору:', error);
    process.exit(1);
  });
}
