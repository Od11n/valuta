// Мінімальні перевірки без зовнішніх залежностей.
//
// За MASTER-PLAN §8 усі керовані тести мають іти через Local Test Scheduler,
// який тримає глобальний ліміт 4 воркерів на машину. Поки планувальник не
// підключено, перевірка лишається технічною: прямий запуск дозволений лише
// з ознакою CI або явним --allow-direct, інакше — код 3.
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { toRatio, leftPercent, parsePercent, nextReset, formatUah, sparkPoints, sampleSeries, direction, formatPct, chatEmbedConfig } from './lib.js';

const managedByScheduler = Boolean(process.env.LTS_JOB_ID);
const runningInCi = Boolean(
  process.env.CI ||
    process.env.WOODPECKER ||
    process.env.CI_PIPELINE_NUMBER ||
    process.env.GITHUB_ACTIONS ||
    process.env.GITLAB_CI
);
const allowDirect = process.env.LTS_ALLOW_DIRECT === '1' || process.argv.includes('--allow-direct');

if (!managedByScheduler && !runningInCi && !allowDirect) {
  console.error(
    [
      'Тести не запускаються напряму.',
      '',
      'Причина: за MASTER-PLAN §8 усі локальні тести йдуть через Local Test Scheduler,',
      'який тримає глобальний ліміт 4 воркерів на всю машину.',
      '',
      'Як правильно:   npm test -- --allow-direct',
      'Для діагностики: npm run test:direct',
    ].join('\n')
  );
  process.exit(3);
}

let passed = 0;

function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

async function checkAsync(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

check('toRatio обрізає в межах 0..1', () => {
  assert.strictEqual(toRatio(0), 0);
  assert.strictEqual(toRatio(50), 0.5);
  assert.strictEqual(toRatio(100), 1);
  assert.strictEqual(toRatio(140), 1);
  assert.strictEqual(toRatio(-5), 0);
  assert.strictEqual(toRatio('abc'), 0);
});

check('leftPercent рахує залишок', () => {
  assert.strictEqual(leftPercent(0), 100);
  assert.strictEqual(leftPercent(36), 64);
  assert.strictEqual(leftPercent(100), 0);
});

check('nextReset обирає найближче майбутнє скидання', () => {
  const now = new Date('2026-12-09T20:00:00Z');
  const usage = {
    rolling: { resetsAt: '2026-12-09T21:22:11.000Z' },
    weekly: { resetsAt: '2026-12-14T00:00:00.000Z' },
    monthly: { resetsAt: '2027-01-02T18:28:14.000Z' },
  };
  const next = nextReset(usage, now);
  assert.strictEqual(next.meter, 'rolling');
  assert.strictEqual(next.at.toISOString(), '2026-12-09T21:22:11.000Z');
});

check('nextReset ігнорує минулі та хибні дати', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  const usage = {
    rolling: { resetsAt: '2026-12-09T21:22:11.000Z' },
    weekly: { resetsAt: 'not-a-date' },
  };
  assert.strictEqual(nextReset(usage, now), null);
});

check('formatUah друкує гривню', () => {
  assert.match(formatUah(41.5), /41,50/);
  assert.ok(formatUah(41.5).includes('₴'));
  assert.strictEqual(formatUah(null), '—');
});

check('sparkPoints нормалізує серію', () => {
  const points = sparkPoints([1, 2, 3]);
  assert.strictEqual(points.length, 3);
  assert.strictEqual(points[0].x, 0);
  assert.strictEqual(points[2].x, 1);
  assert.strictEqual(points[0].y, 1);
  assert.strictEqual(points[2].y, 0);
  assert.deepStrictEqual(sparkPoints([5]), []);
});

check('sampleSeries розріджує, зберігаючи кінці', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ t: `2026-12-01T00:${String(i % 60).padStart(2, '0')}:00Z`, v: i }));
  const thin = sampleSeries(many, 10);
  assert.strictEqual(thin.length, 10);
  assert.strictEqual(thin[0].v, 0);
  assert.strictEqual(thin[9].v, 199);
  assert.strictEqual(sampleSeries(many.slice(0, 5), 10).length, 5);
  assert.deepStrictEqual(sampleSeries(null, 10), []);
});

check('direction визначає ріст і падіння', () => {
  const up = direction([
    { t: '2026-12-08T12:00:00Z', v: 45.0 },
    { t: '2026-12-09T12:00:00Z', v: 45.45 },
  ]);
  assert.strictEqual(up.dir, 'up');
  assert.ok(Math.abs(up.pct - 1) < 0.001, `очікували +1 %, отримано ${up.pct}`);
  assert.ok(up.delta > 0);

  const down = direction([
    { t: '2026-12-08T12:00:00Z', v: 45.0 },
    { t: '2026-12-09T12:00:00Z', v: 44.55 },
  ]);
  assert.strictEqual(down.dir, 'down');
  assert.ok(down.pct < 0);

  const flat = direction([
    { t: '2026-12-08T12:00:00Z', v: 45.0 },
    { t: '2026-12-09T12:00:00Z', v: 45.0 },
  ]);
  assert.strictEqual(flat.dir, 'flat');
});

check('direction не вигадує без даних', () => {
  assert.strictEqual(direction([]), null);
  assert.strictEqual(direction([{ t: '2026-12-09T12:00:00Z', v: 45 }]), null);
  assert.strictEqual(direction([{ t: 'bad', v: 1 }, { t: '2026-12-09T12:00:00Z', v: 2 }]), null);
});

check('direction не називає зміною за добу історію коротшу за добу', () => {
  // Дві точки з інтервалом 1 годину: це не «за останню добу».
  const shortHistory = direction([
    { t: '2026-12-09T11:00:00Z', v: 45.0 },
    { t: '2026-12-09T12:00:00Z', v: 45.9 },
  ]);
  assert.strictEqual(shortHistory, null);
});

check('formatPct має знак і два знаки', () => {
  assert.strictEqual(formatPct(1.234), '+1.23%');
  assert.strictEqual(formatPct(-0.5), '−0.50%');
  assert.strictEqual(formatPct(0), '0.00%');
  assert.strictEqual(formatPct('abc'), '');
});

check('chatEmbedConfig приймає сервер і необовʼязковий канал', () => {
  assert.deepStrictEqual(
    chatEmbedConfig({ provider: 'discord', serverId: '1580350720987766968', channelId: '355719584830980096' }),
    { serverId: '1580350720987766968', channelId: '355719584830980096' }
  );
  // без каналу теж працює
  assert.deepStrictEqual(
    chatEmbedConfig({ provider: 'discord', serverId: '1580350720987766968' }),
    { serverId: '1580350720987766968', channelId: null }
  );
  // порожньо — секція не показується
  assert.strictEqual(chatEmbedConfig({ provider: 'discord', serverId: '', channelId: '' }), null);
  assert.strictEqual(chatEmbedConfig(null), null);
  assert.strictEqual(chatEmbedConfig({}), null);
  // не-сніжинки відкидаємо
  assert.strictEqual(chatEmbedConfig({ provider: 'discord', serverId: 'abc' }), null);
  // інший провайдер не вбудовуємо
  assert.strictEqual(chatEmbedConfig({ provider: 'telegram', serverId: '1580350720987766968' }), null);
});

check('parsePercent відрізняє відсутнє значення від 0%', () => {
  assert.strictEqual(parsePercent(0), 0);
  assert.strictEqual(parsePercent('36'), 36);
  assert.strictEqual(parsePercent(140), 140);
  assert.strictEqual(parsePercent(-5), 0);
  assert.strictEqual(parsePercent(null), null);
  assert.strictEqual(parsePercent(undefined), null);
  assert.strictEqual(parsePercent(''), null);
  assert.strictEqual(parsePercent('abc'), null);
});

mkdirSync('.tmp', { recursive: true });
const collectDir = mkdtempSync(join(process.cwd(), '.tmp', 'collect-'));
process.env.DATA_DIR = collectDir;
const { parseHistory, recordHistory, writeJson, collectLimits, collectRates, pickFiat } = await import('./collect.mjs');

check('parseHistory відкидає пошкоджений JSON і не-масив', () => {
  assert.deepStrictEqual(parseHistory('[]'), []);
  assert.throws(() => parseHistory('not json'));
  assert.throws(() => parseHistory('{}'));
});

const ratesFixture = {
  fetchedAt: '2026-12-15T00:00:00Z',
  fiat: { USD: { rate: 45.33 }, EUR: { rate: 48.67 }, CNY: { rate: 6.77 } },
  btc: { uah: 2061797 },
};

try {
  writeFileSync(join(collectDir, 'history.json'), 'not json');
  await assert.rejects(() => recordHistory(ratesFixture));
  assert.strictEqual(readFileSync(join(collectDir, 'history.json'), 'utf8'), 'not json');
  passed += 1;
  console.log(`ok ${passed} - recordHistory не перезаписує пошкоджену історію`);

  writeFileSync(join(collectDir, 'history.json'), JSON.stringify([{ t: '2026-12-14T00:00:00Z', USD: 44 }]));
  await recordHistory(ratesFixture);
  const hist = JSON.parse(readFileSync(join(collectDir, 'history.json'), 'utf8'));
  assert.strictEqual(hist.length, 2);
  assert.deepStrictEqual(hist[0], { t: '2026-12-14T00:00:00Z', USD: 44 });
  assert.strictEqual(hist[1].USD, 45.33);
  assert.strictEqual(hist[1].BTC, 2061797);
  passed += 1;
  console.log(`ok ${passed} - recordHistory додає точку, зберігаючи старі`);

  // Конкурентні записи: жоден не має впасти через спільний .tmp і не лишати temp-файлів.
  const raceValues = Array.from({ length: 12 }, (_, i) => ({ i, text: `v${i}` }));
  await Promise.all(raceValues.map((v) => writeJson('race.json', v)));
  const raceFinal = JSON.parse(readFileSync(join(collectDir, 'race.json'), 'utf8'));
  assert.ok(raceValues.some((v) => v.i === raceFinal.i), `неочікуваний вміст: ${JSON.stringify(raceFinal)}`);
  assert.deepStrictEqual(readdirSync(collectDir).filter((f) => f.endsWith('.tmp')), []);
  passed += 1;
  console.log(`ok ${passed} - writeJson витримує конкурентні записи без .tmp-файлів`);

  // Історія понад ліміт обрізається до 5000, зберігаючи нову точку.
  const many = Array.from({ length: 5001 }, (_, i) => ({ t: '2026-01-01T00:00:00Z', v: i }));
  writeFileSync(join(collectDir, 'history.json'), JSON.stringify(many));
  await recordHistory(ratesFixture);
  const trimmed = JSON.parse(readFileSync(join(collectDir, 'history.json'), 'utf8'));
  assert.strictEqual(trimmed.length, 5000);
  assert.strictEqual(trimmed[0].v, 2);
  assert.strictEqual(trimmed[4999].USD, 45.33);
  passed += 1;
  console.log(`ok ${passed} - recordHistory обрізає історію до 5000 точок`);
} finally {
  rmSync(collectDir, { recursive: true, force: true });
}

const realFetch = globalThis.fetch;
const jsonResponse = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

function withMockFetch(fn, handler) {
  return async () => {
    globalThis.fetch = async (url, init) => handler(String(url), init);
    try {
      await fn();
    } finally {
      globalThis.fetch = realFetch;
    }
  };
}

check('pickFiat відкидає відсутні та нечислові курси', () => {
  assert.deepStrictEqual(pickFiat([{ cc: 'USD', rate: '45.33', exchangedate: '15.12.2026' }], 'USD'), {
    rate: 45.33,
    date: '15.12.2026',
  });
  assert.strictEqual(pickFiat([{ cc: 'USD', rate: 'abc' }], 'USD'), null);
  assert.strictEqual(pickFiat([{ cc: 'USD', rate: 0 }], 'USD'), null);
  assert.strictEqual(pickFiat([], 'USD'), null);
  assert.strictEqual(pickFiat(null, 'USD'), null);
});

await checkAsync('collectLimits: без ключа помилка, з ключем — Bearer і usage', async () => {
  const keyBackup = process.env.OPENCODE_API_KEY;
  delete process.env.OPENCODE_API_KEY;
  try {
    await assert.rejects(() => collectLimits(), /OPENCODE_API_KEY/);
  } finally {
    if (keyBackup !== undefined) process.env.OPENCODE_API_KEY = keyBackup;
  }

  process.env.OPENCODE_API_KEY = 'test-key';
  let seenAuth = null;
  let seenUrl = null;
  try {
    await withMockFetch(
      async () => {
        const res = await collectLimits();
        assert.strictEqual(res.usage.rolling.percent, 12);
        assert.ok(!Number.isNaN(Date.parse(res.fetchedAt)));
        assert.strictEqual(seenAuth, 'Bearer test-key');
        assert.match(seenUrl, /\/v1\/usage$/);
      },
      (url, init) => {
        seenUrl = url;
        seenAuth = init?.headers?.Authorization;
        return jsonResponse({ usage: { rolling: { percent: 12 } } });
      }
    )();
  } finally {
    if (keyBackup === undefined) delete process.env.OPENCODE_API_KEY;
    else process.env.OPENCODE_API_KEY = keyBackup;
  }
});

await checkAsync(
  'collectRates: нечисловий курс пропускається, відсутній BTC — btc null',
  withMockFetch(
    async () => {
      const rates = await collectRates();
      assert.strictEqual(rates.fiat.USD, undefined);
      assert.strictEqual(rates.fiat.EUR.rate, 48.67);
      assert.strictEqual(rates.fiat.CNY.rate, 6.77);
      assert.strictEqual(rates.btc, null);
      assert.strictEqual(rates.source.fiat, 'NBU');
      assert.strictEqual(rates.source.btc, null);
    },
    (url) => {
      if (url.includes('bank.gov.ua')) {
        return jsonResponse([
          { cc: 'USD', rate: 'abc', exchangedate: '15.12.2026' },
          { cc: 'EUR', rate: '48.67', exchangedate: '15.12.2026' },
          { cc: 'CNY', rate: '6.77', exchangedate: '15.12.2026' },
        ]);
      }
      if (url.includes('coingecko')) return jsonResponse({});
      throw new Error(`неочікуваний URL: ${url}`);
    }
  )
);

await checkAsync(
  'collectRates: порожня відповідь НБУ — помилка, а не порожні курси',
  withMockFetch(
    async () => {
      await assert.rejects(() => collectRates(), /НБУ/);
    },
    (url) => {
      if (url.includes('bank.gov.ua')) return jsonResponse([]);
      throw new Error(`неочікуваний URL: ${url}`);
    }
  )
);

await checkAsync(
  'collectLimits: usage не обʼєкт (масив або рядок) — помилка',
  withMockFetch(
    async () => {
      const keyBackup = process.env.OPENCODE_API_KEY;
      process.env.OPENCODE_API_KEY = 'test-key';
      try {
        await assert.rejects(() => collectLimits(), /usage/);
        await assert.rejects(() => collectLimits(), /usage/);
      } finally {
        if (keyBackup === undefined) delete process.env.OPENCODE_API_KEY;
        else process.env.OPENCODE_API_KEY = keyBackup;
      }
    },
    (() => {
      let n = 0;
      return () => jsonResponse({ usage: n++ === 0 ? [] : 'bad' });
    })()
  )
);

await checkAsync('collectRates: BTC без валідного курсу — btc null, source.btc null', async () => {
  let cg = 0;
  await withMockFetch(
    async () => {
      const r1 = await collectRates();
      assert.strictEqual(r1.btc, null);
      assert.strictEqual(r1.source.btc, null);
      const r2 = await collectRates();
      assert.deepStrictEqual(r2.btc, { uah: 2061797, usd: null });
      assert.strictEqual(r2.source.btc, 'CoinGecko');
    },
    (url) => {
      if (url.includes('bank.gov.ua')) {
        return jsonResponse([{ cc: 'USD', rate: '45.33', exchangedate: '16.12.2026' }]);
      }
      if (url.includes('coingecko')) {
        cg += 1;
        return jsonResponse(cg === 1 ? { bitcoin: {} } : { bitcoin: { uah: 2061797 } });
      }
      throw new Error(`неочікуваний URL: ${url}`);
    }
  )();
});

console.log(`\nУсі перевірки пройдено: ${passed}`);
