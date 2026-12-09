// Чисті функції для сайту й тестів.

export function toRatio(percent) {
  const n = Number(percent);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n / 100));
}

export function leftPercent(percent) {
  return 100 - Math.round(toRatio(percent) * 100);
}

export function nextReset(usage, now = new Date()) {
  if (!usage) return null;
  let best = null;
  for (const meter of ['rolling', 'weekly', 'monthly']) {
    const at = usage[meter]?.resetsAt;
    if (!at) continue;
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) continue;
    if (date.getTime() <= now.getTime()) continue;
    if (!best || date < best.at) best = { meter, at: date };
  }
  return best;
}

export function formatUah(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₴';
}

export function sparkPoints(values) {
  const nums = values.map(Number).filter(Number.isFinite);
  if (nums.length < 2) return [];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  return nums.map((v, i) => ({ x: i / (nums.length - 1), y: 1 - (v - min) / span }));
}

// Прогноз: коли метр дійде до 100 % за поточного темпу.
// Оцінка за методом найменших квадратів по точках { t, v }.
export function forecastExhaustion(series, now = new Date()) {
  if (!Array.isArray(series) || series.length < 2) return null;
  const points = series
    .map((p) => ({ t: new Date(p.t).getTime(), v: Number(p.v) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);
  if (points.length < 2) return null;

  const last = points[points.length - 1];
  if (last.v >= 100) return null;

  const t0 = points[0].t;
  const xs = points.map((p) => (p.t - t0) / 86400000);
  const ys = points.map((p) => p.v);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  if (den === 0) return null;

  const slope = num / den; // відсотків на добу
  if (!Number.isFinite(slope) || slope <= 0.01) return null;

  const daysLeft = (100 - last.v) / slope;
  if (!Number.isFinite(daysLeft) || daysLeft <= 0 || daysLeft > 400) return null;

  return {
    daysLeft,
    at: new Date(last.t + daysLeft * 86400000),
    slope,
    samples: n,
  };
}

// Людський формат залишку часу.
export function formatDaysLeft(days) {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1) {
    const hours = Math.round(n * 24);
    return hours < 1 ? 'менш ніж за годину' : `за ${hours} год`;
  }
  const whole = Math.floor(n);
  const word = whole % 10 === 1 && whole % 100 !== 11 ? 'день'
    : whole % 10 >= 2 && whole % 10 <= 4 && (whole % 100 < 10 || whole % 100 >= 20) ? 'дні'
    : 'днів';
  return `за ${whole} ${word}`;
}

