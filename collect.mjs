#!/usr/bin/env node
// Збирає ліміти OpenCode Go, курси НБУ та біткоїн у JSON для статичного сайту.
// Запускається cron-конвеєром Woodpecker; ключ приходить із секрета.
import { writeFile, rename, readFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const DATA_DIR = process.env.DATA_DIR || '/var/www/vallhalla/data';
const HISTORY_LIMIT = 5000;
const USAGE_LIMIT = 4000;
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

async function writeJson(name, value) {
  const target = join(DATA_DIR, name);
  const tmp = `${target}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  await rename(tmp, target);
}

async function readJson(name, fallback) {
  try {
    return JSON.parse(await readFile(join(DATA_DIR, name), 'utf8'));
  } catch {
    return fallback;
  }
}

async function collectLimits() {
  const key = process.env.OPENCODE_API_KEY;
  if (!key) throw new Error('OPENCODE_API_KEY не заданий');

  const body = await getJson('https://opencode.ai/inference/go/v1/usage', {
    headers: { Authorization: `Bearer ${key}` },
  });

  if (!body?.usage) throw new Error('несподівана відповідь usage');

  return { fetchedAt: new Date().toISOString(), usage: body.usage };
}

function pickFiat(rows, code) {
  const row = rows.find((r) => r.cc === code);
  if (!row) return null;
  return { rate: Number(row.rate), date: row.exchangedate };
}

async function collectRates() {
  const nbu = await getJson('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json');
  const fiat = {};
  for (const code of ['USD', 'EUR', 'CNY']) {
    const row = pickFiat(nbu, code);
    if (row) fiat[code] = row;
  }

  let btc = null;
  try {
    const price = await getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=uah,usd');
    if (price?.bitcoin) btc = { uah: price.bitcoin.uah, usd: price.bitcoin.usd };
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

    const usage = await readJson('usage.json', []);
    const snapshot = { t: limits.fetchedAt };
    for (const key of ['rolling', 'weekly', 'monthly']) {
      const percent = limits.usage?.[key]?.percent;
      if (Number.isFinite(Number(percent))) snapshot[key] = Number(percent);
    }
    // Тримаємо не більше однієї точки на 10 хвилин, щоб прогноз не шумів.
    const previous = usage.at(-1);
    const tooSoon = previous && Date.now() - new Date(previous.t).getTime() < 10 * 60_000;
    if (tooSoon) usage[usage.length - 1] = snapshot;
    else usage.push(snapshot);
    await writeJson('usage.json', usage.slice(-USAGE_LIMIT));

    console.log('limits.json:', JSON.stringify(limits.usage));
    console.log(`usage.json: ${usage.length} точок`);
  } catch (error) {
    failures += 1;
    console.error('Ліміти не зібрано:', error.message);
  }

  try {
    const rates = await collectRates();
    await writeJson('rates.json', rates);

    const history = await readJson('history.json', []);
    const point = { t: rates.fetchedAt };
    if (rates.fiat.USD) point.USD = rates.fiat.USD.rate;
    if (rates.fiat.EUR) point.EUR = rates.fiat.EUR.rate;
    if (rates.fiat.CNY) point.CNY = rates.fiat.CNY.rate;
    if (rates.btc?.uah) point.BTC = rates.btc.uah;

    const last = history.at(-1);
    const sameDay = last && new Date(last.t).toDateString() === new Date(point.t).toDateString();
    const lastFiat = last && ['USD', 'EUR', 'CNY'].every((c) => last[c] === point[c]);
    if (!(sameDay && lastFiat)) history.push(point);
    else history[history.length - 1] = { ...last, ...point };

    await writeJson('history.json', history.slice(-HISTORY_LIMIT));
    console.log('rates.json:', JSON.stringify(rates.fiat), 'btc:', Boolean(rates.btc));
  } catch (error) {
    failures += 1;
    console.error('Курси не зібрано:', error.message);
  }

  if (failures === 2) {
    console.error('Обидва джерела недоступні — лишаю попередні дані.');
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Помилка збору:', error);
  process.exit(1);
});
