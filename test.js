// Мінімальні перевірки без зовнішніх залежностей.
//
// За MASTER-PLAN §8 усі керовані тести мають іти через Local Test Scheduler,
// який тримає глобальний ліміт 4 воркерів на машину. Поки планувальник не
// підключено, перевірка лишається технічною: прямий запуск дозволений лише
// з ознакою CI або явним --allow-direct, інакше — код 3.
import assert from 'node:assert';
import { toRatio, leftPercent, nextReset, formatUah, sparkPoints, forecastExhaustion, formatDaysLeft } from './lib.js';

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

check('forecastExhaustion рахує темп і дату', () => {
  const series = [
    { t: '2026-12-01T00:00:00Z', v: 10 },
    { t: '2026-12-02T00:00:00Z', v: 15 },
    { t: '2026-12-03T00:00:00Z', v: 20 },
  ];
  const fc = forecastExhaustion(series);
  assert.ok(fc, 'прогноз має бути');
  assert.ok(Math.abs(fc.slope - 5) < 0.001, `темп 5 %/добу, отримано ${fc.slope}`);
  assert.ok(Math.abs(fc.daysLeft - 16) < 0.001, `16 діб, отримано ${fc.daysLeft}`);
  assert.strictEqual(fc.samples, 3);
});

check('forecastExhaustion не вигадує прогноз без даних', () => {
  assert.strictEqual(forecastExhaustion([]), null);
  assert.strictEqual(forecastExhaustion([{ t: '2026-12-01T00:00:00Z', v: 10 }]), null);
  // рівний темп — нульовий нахил
  assert.strictEqual(
    forecastExhaustion([
      { t: '2026-12-01T00:00:00Z', v: 10 },
      { t: '2026-12-02T00:00:00Z', v: 10 },
    ]),
    null
  );
  // спад не прогнозуємо
  assert.strictEqual(
    forecastExhaustion([
      { t: '2026-12-01T00:00:00Z', v: 20 },
      { t: '2026-12-02T00:00:00Z', v: 10 },
    ]),
    null
  );
  // уже вичерпано
  assert.strictEqual(
    forecastExhaustion([
      { t: '2026-12-01T00:00:00Z', v: 90 },
      { t: '2026-12-02T00:00:00Z', v: 100 },
    ]),
    null
  );
});

check('formatDaysLeft відмінює дні', () => {
  assert.strictEqual(formatDaysLeft(1.2), 'за 1 день');
  assert.strictEqual(formatDaysLeft(3.5), 'за 3 дні');
  assert.strictEqual(formatDaysLeft(11.2), 'за 11 днів');
  assert.strictEqual(formatDaysLeft(21.4), 'за 21 день');
  assert.strictEqual(formatDaysLeft(0.2), 'за 5 год');
  assert.strictEqual(formatDaysLeft(0), '');
});

console.log(`\nУсі перевірки пройдено: ${passed}`);
