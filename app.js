import { leftPercent, nextReset, formatUah, sparkPoints, forecastExhaustion, formatDaysLeft } from './lib.js?v=5';

const MIN_FORECAST_HOURS = 6;

const METERS = [
  { key: 'rolling', name: '5 годин', hint: 'ковзне вікно' },
  { key: 'weekly', name: 'Тиждень', hint: 'скидається в понеділок 00:00 UTC' },
  { key: 'monthly', name: 'Місяць', hint: 'скидається з новим оплаченим періодом' },
];

const $ = (id) => document.getElementById(id);

async function loadJson(path) {
  try {
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function formatStamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCountdown(iso) {
  if (!iso) return '';
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return '';
  const ms = target.getTime() - Date.now();
  if (ms <= 0) return 'ось-ось';
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days >= 1) return `через ${days} дн ${hours % 24} год`;
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  return hours > 0 ? `через ${hours} год ${minutes} хв` : `через ${minutes} хв`;
}

function renderLimits(data, usageHistory) {
  const box = $('meters');
  box.textContent = '';
  const usage = data?.usage;
  if (!usage) {
    box.innerHTML = '<p class="empty">Даних ще немає. Перший збір запуститься за розкладом.</p>';
    $('limits-stamp').textContent = '—';
    $('forecast-note').textContent = '';
    return;
  }

  const forecasts = [];

  for (const meta of METERS) {
    const meter = usage[meta.key] || {};
    const used = Number.isFinite(Number(meter.percent)) ? Math.round(Number(meter.percent)) : null;
    const row = document.createElement('div');

    const top = document.createElement('div');
    top.className = 'meter-top';
    const name = document.createElement('span');
    name.className = 'meter-name';
    name.textContent = meta.name;
    const value = document.createElement('span');
    value.className = 'meter-value';
    value.textContent = used === null ? '—' : `${used}% використано · ${leftPercent(used)}% вільно`;
    top.append(name, value);

    const bar = document.createElement('div');
    bar.className = 'bar' + (used !== null && used >= 90 ? ' bad' : used !== null && used >= 70 ? ' warn' : '');
    const fill = document.createElement('span');
    fill.style.width = `${Math.min(100, Math.max(0, used ?? 0))}%`;
    bar.append(fill);

    const sub = document.createElement('p');
    sub.className = 'meter-sub';
    const parts = [meta.hint];
    if (meter.status === 'rate-limited') parts.push('ліміт вичерпано');
    const countdown = formatCountdown(meter.resetsAt);
    if (countdown) parts.push(`скидання ${countdown}`);

    if (Array.isArray(usageHistory) && usageHistory.length >= 3) {
      const cutoff = Date.now() - 7 * 86400000;
      const series = usageHistory
        .map((p) => ({ t: p.t, v: p[meta.key] }))
        .filter((p) => Number.isFinite(Number(p.v)) && new Date(p.t).getTime() >= cutoff);
      const spanHours = series.length >= 2
        ? (new Date(series[series.length - 1].t).getTime() - new Date(series[0].t).getTime()) / 3600000
        : 0;
      const fc = spanHours >= MIN_FORECAST_HOURS ? forecastExhaustion(series) : null;
      if (fc && meter.resetsAt && fc.at < new Date(meter.resetsAt)) {
        const day = fc.at.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
        parts.push(`за темпом вичерпається ${formatDaysLeft(fc.daysLeft)} (~${day})`);
        forecasts.push(meta.name.toLowerCase());
      }
    }

    sub.textContent = parts.join(' · ');

    row.append(top, bar, sub);
    box.append(row);
  }

  $('limits-stamp').textContent = formatStamp(data.fetchedAt);

  const next = nextReset(usage);
  $('next-reset').textContent = next
    ? `Найближче скидання: ${METERS.find((m) => m.key === next.meter)?.name ?? next.meter} — ${formatCountdown(next.at.toISOString())}.`
    : '';

  $('forecast-note').textContent = forecasts.length
    ? `Прогноз — це оцінка за темпом витрат, а не гарантія. Пораховано для: ${forecasts.join(', ')}.`
    : 'Замало історії для прогнозу — вона накопичиться за кілька зборів.';
}

function historySeries(history, pick) {
  if (!Array.isArray(history)) return [];
  return history.map(pick).filter((v) => Number.isFinite(Number(v)));
}

function drawSpark(canvas, series) {
  const points = sparkPoints(series);
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 96;
  const h = canvas.clientHeight || 28;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  if (points.length < 2) return;

  const style = getComputedStyle(document.documentElement);
  ctx.strokeStyle = style.getPropertyValue('--muted').trim() || '#8b94a7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = p.x * (w - 2) + 1;
    const y = p.y * (h - 4) + 2;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function renderRates(rates, history) {
  const body = $('rates-body');
  body.textContent = '';
  if (!rates) {
    body.innerHTML = '<tr><td colspan="3" class="empty">Даних ще немає.</td></tr>';
    $('rates-stamp').textContent = '—';
    return;
  }

  const rows = [];

  for (const code of ['USD', 'EUR', 'CNY']) {
    const fiat = rates.fiat?.[code];
    if (!fiat) continue;
    const series = historySeries(history, (p) => p[code]);
    rows.push({
      label: `${code} → UAH`,
      value: formatUah(fiat.rate),
      series,
      hint: fiat.date ? `НБУ, ${fiat.date}` : 'НБУ',
    });
  }

  if (rates.btc?.uah) {
    rows.push({
      label: 'BTC → UAH',
      value: formatUah(rates.btc.uah),
      series: historySeries(history, (p) => p.BTC),
      hint: 'CoinGecko',
    });
  }

  if (rows.length === 0) {
    body.innerHTML = '<tr><td colspan="3" class="empty">Даних ще немає.</td></tr>';
  }

  for (const row of rows) {
    const tr = document.createElement('tr');

    const nameCell = document.createElement('td');
    nameCell.textContent = row.label;

    const valueCell = document.createElement('td');
    valueCell.className = 'num';
    valueCell.textContent = row.value;

    const sparkCell = document.createElement('td');
    const canvas = document.createElement('canvas');
    canvas.className = 'spark';
    sparkCell.append(canvas);

    tr.append(nameCell, valueCell, sparkCell);
    body.append(tr);

    requestAnimationFrame(() => drawSpark(canvas, row.series));
  }

  $('rates-stamp').textContent = formatStamp(rates.fetchedAt);
}

async function refresh() {
  const [limits, rates, history, usageHistory, version] = await Promise.all([
    loadJson('data/limits.json'),
    loadJson('data/rates.json'),
    loadJson('data/history.json'),
    loadJson('data/usage.json'),
    loadJson('version.json'),
  ]);

  renderLimits(limits, usageHistory);
  renderRates(rates, history);

  const updated = limits?.fetchedAt || rates?.fetchedAt;
  $('updated').textContent = formatStamp(updated);
  $('version').textContent = version?.commit ? `Версія: ${String(version.commit).slice(0, 7)}` : '';

  const stale = updated && Date.now() - new Date(updated).getTime() > 3 * 3_600_000;
  if (stale) {
    $('updated').textContent = `${formatStamp(updated)} (дані застарілі)`;
  }
}

refresh();
setInterval(refresh, 60_000);
