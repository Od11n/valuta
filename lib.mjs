// Чисті функції, які використовують і сайт, і тести.

/** Ліміт у відсотках → частка, обрізана в [0, 1]. */
export function toRatio(percent) {
  const n = Number(percent);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n / 100));
}

/** Скільки лишилось, у відсотках. */
export function leftPercent(percent) {
  return 100 - Math.round(toRatio(percent) * 100);
}

/** Найближче скидання з трьох метрів — для рядка «наступне скидання». */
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

/** Формат суми в гривні без копійок. */
export function formatUah(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₴';
}

/** Точки для спарклайну: масив значень у координати 0..1 (y інвертований). */
export function sparkPoints(values) {
  const nums = values.map(Number).filter(Number.isFinite);
  if (nums.length < 2) return [];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  return nums.map((v, i) => ({
    x: i / (nums.length - 1),
    y: 1 - (v - min) / span,
  }));
}
