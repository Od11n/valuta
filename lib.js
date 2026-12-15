// Чисті функції для сайту й тестів.

export function toRatio(percent) {
  const n = Number(percent);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n / 100));
}

export function leftPercent(percent) {
  return 100 - Math.round(toRatio(percent) * 100);
}

// Відсоток ліміту з API: порожнє/нечислове значення — це «немає даних» (null),
// а не 0% використано. Від'ємні значення підіймаємо до 0.
export function parsePercent(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.round(n));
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

// Розріджує серію до maxPoints точок, зберігаючи крайні.
export function sampleSeries(points, maxPoints = 60) {
  const arr = (Array.isArray(points) ? points : []).filter((p) => Number.isFinite(Number(p.v)));
  if (arr.length <= maxPoints) return arr;
  const step = (arr.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, i) => arr[Math.round(i * step)]);
}

// Напрямок руху: останнє значення проти того, що було lookbackMs тому.
export function direction(series, lookbackMs = 86400000) {
  if (!Array.isArray(series) || series.length < 2) return null;
  const points = series
    .map((p) => ({ t: new Date(p.t).getTime(), v: Number(p.v) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);
  if (points.length < 2) return null;

  const last = points[points.length - 1];
  const cutoff = last.t - lookbackMs;
  // Базою служить найсвіжіший запис не новіший за cutoff. Якщо такого немає,
  // історія коротша за добу, і показувати «зміну за добу» не можна.
  let base = null;
  for (const point of points) {
    if (point.t <= cutoff) base = point;
  }
  if (!base || !(base.v > 0)) return null;

  const delta = last.v - base.v;
  const pct = (delta / base.v) * 100;
  const dir = Math.abs(pct) < 0.05 ? 'flat' : pct > 0 ? 'up' : 'down';
  return { dir, delta, pct, from: base.v, to: last.v };
}

export function formatPct(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toFixed(2)}%`;
}

// Конфігурація вбудови чату. Потрібен лише ID сервера; канал — за бажанням.
export function chatEmbedConfig(config) {
  if (!config || config.provider !== 'discord') return null;
  const snowflake = /^\d{15,21}$/;
  const serverId = String(config.serverId ?? '').trim();
  if (!snowflake.test(serverId)) return null;
  const channelId = String(config.channelId ?? '').trim();
  return {
    serverId,
    channelId: snowflake.test(channelId) ? channelId : null,
  };
}
