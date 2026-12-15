import { leftPercent, nextReset, formatUah, sparkPoints, sampleSeries, direction, formatPct, chatEmbedConfig, parsePercent } from './lib.js?v=21';

const METERS = [
  { key: 'rolling', name: '5 годин', hint: 'ковзне вікно' },
  { key: 'weekly', name: 'Тиждень', hint: 'скидається в понеділок 00:00 UTC' },
  { key: 'monthly', name: 'Місяць', hint: 'скидається з новим оплаченим періодом' },
];

const $ = (id) => document.getElementById(id);

const FETCH_TIMEOUT_MS = 5_000;

async function loadJson(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(path, { cache: 'no-store', signal: controller.signal });
    // 404 — даних ще немає (перший збір не запускався). Інші невдачі — помилка завантаження.
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'error' };
    return { status: 'ok', data: await res.json() };
  } catch {
    return { status: 'error' };
  } finally {
    clearTimeout(timer);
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
  // Минулий час не показуємо як «ось-ось»: інакше при застарілих даних
  // підпис висить безстроково.
  if (ms <= 0) return '';
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days >= 1) return `через ${days} дн ${hours % 24} год`;
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  if (hours > 0) return `через ${hours} год ${minutes} хв`;
  return minutes > 0 ? `через ${minutes} хв` : 'через <1 хв';
}

function renderLimits(data, loadFailed = false) {
  const box = $('meters');
  box.textContent = '';
  const usage = data?.usage;
  if (!usage) {
    box.innerHTML = loadFailed
      ? '<p class="empty">Не вдалося завантажити ліміти. Спробую ще раз за хвилину.</p>'
      : '<p class="empty">Даних ще немає. Перший збір запуститься за розкладом.</p>';
    $('limits-stamp').textContent = '—';
    return;
  }

  for (const meta of METERS) {
    const meter = usage[meta.key] || {};
    const used = parsePercent(meter.percent);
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

    sub.textContent = parts.join(' · ');

    row.append(top, bar, sub);
    box.append(row);
  }

  $('limits-stamp').textContent = formatStamp(data.fetchedAt);

  const next = nextReset(usage);
  $('next-reset').textContent = next
    ? `Найближче скидання: ${METERS.find((m) => m.key === next.meter)?.name ?? next.meter} — ${formatCountdown(next.at.toISOString())}.`
    : '';
}

// Точки історії для конкретної валюти: [{ t, v }], тільки за останні 7 днів.
function seriesFor(history, pick, days = 7) {
  if (!Array.isArray(history)) return [];
  const cutoff = Date.now() - days * 86400000;
  return history
    .map((p) => ({ t: p.t, v: Number(pick(p)) }))
    .filter((p) => Number.isFinite(p.v) && new Date(p.t).getTime() >= cutoff);
}

// Малює лінію з заливкою. Колір — за напрямком руху.
function drawChart(canvas, series, dir) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 140;
  const h = canvas.clientHeight || 40;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const thinned = sampleSeries(series, 80);
  const points = sparkPoints(thinned.map((p) => p.v));
  if (points.length < 2) return;

  const style = getComputedStyle(document.documentElement);
  const color = dir === 'up'
    ? style.getPropertyValue('--ok').trim() || '#46c08a'
    : dir === 'down'
      ? style.getPropertyValue('--bad').trim() || '#e06c6c'
      : style.getPropertyValue('--muted').trim() || '#8b94a7';

  const xy = points.map((p) => ({ x: p.x * (w - 2) + 1, y: p.y * (h - 4) + 2 }));

  // заливка під лінією
  ctx.beginPath();
  ctx.moveTo(xy[0].x, h);
  xy.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(xy[xy.length - 1].x, h);
  ctx.closePath();
  ctx.fillStyle = color + '22';
  ctx.fill();

  // сама лінія
  ctx.beginPath();
  xy.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // остання точка
  const lastPoint = xy[xy.length - 1];
  ctx.beginPath();
  ctx.arc(lastPoint.x, lastPoint.y, 2, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

const ARROW = { up: '▲', down: '▼', flat: '–' };

function renderRates(rates, history, loadFailed = false) {
  const body = $('rates-body');
  body.textContent = '';
  if (!rates) {
    body.innerHTML = loadFailed
      ? '<tr><td colspan="3" class="empty">Не вдалося завантажити курси. Спробую ще раз за хвилину.</td></tr>'
      : '<tr><td colspan="3" class="empty">Даних ще немає.</td></tr>';
    $('rates-stamp').textContent = '—';
    return;
  }

  const rows = [];

  for (const code of ['USD', 'EUR', 'CNY']) {
    const fiat = rates.fiat?.[code];
    if (!fiat) continue;
    rows.push({
      label: `${code} → UAH`,
      value: formatUah(fiat.rate),
      series: seriesFor(history, (p) => p[code]),
      hint: fiat.date ? `НБУ, ${fiat.date}` : 'НБУ',
    });
  }

  if (rates.btc?.uah) {
    rows.push({
      label: 'BTC → UAH',
      value: formatUah(rates.btc.uah),
      series: seriesFor(history, (p) => p.BTC),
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
    const dirInfo = direction(row.series);
    const dir = dirInfo?.dir ?? 'flat';

    const valueLine = document.createElement('span');
    valueLine.textContent = row.value;
    valueCell.append(valueLine);

    if (dirInfo) {
      const delta = document.createElement('span');
      delta.className = `delta ${dir}`;
      delta.textContent = dir === 'flat' ? 'без змін' : `${ARROW[dir]} ${formatPct(dirInfo.pct)}`;
      delta.title = 'Зміна за останню добу';
      valueCell.append(delta);
    }

    const chartCell = document.createElement('td');
    const canvas = document.createElement('canvas');
    canvas.className = 'chart';
    const dirText = dirInfo ? (dir === 'flat' ? ', без змін' : `, стрілка ${ARROW[dir]} ${formatPct(dirInfo.pct)}`) : '';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Графік ${row.label} за 7 днів: ${row.value}${dirText}`);
    chartCell.append(canvas);

    tr.append(nameCell, valueCell, chartCell);
    body.append(tr);

    requestAnimationFrame(() => drawChart(canvas, row.series, dir));
  }

  $('rates-stamp').textContent = formatStamp(rates.fetchedAt);
}

// Чат вбудовуємо, лише коли в chat.json є валідний ID сервера.
// Малюємо ОДИН раз: повторний рендер знищував віджет (скрипт WidgetBot
// уже завантажений, і новий елемент лишався порожнім).
let renderedChatKey = null;

function renderChat(config) {
  const section = $('chat');
  const box = $('chat-body');
  if (!section || !box) return;

  // Транзієнтна помилка завантаження конфігу не має ховати чат.
  if (config === null || config === undefined) return;

  const embed = chatEmbedConfig(config);
  const key = embed ? `${embed.serverId}/${embed.channelId ?? ''}` : '';
  if (key === renderedChatKey) return;

  if (!embed) {
    section.hidden = true;
    box.textContent = '';
    renderedChatKey = '';
    return;
  }

  section.hidden = false;
  box.textContent = '';

  const widget = document.createElement('widgetbot');
  widget.setAttribute('server', embed.serverId);
  if (embed.channelId) widget.setAttribute('channel', embed.channelId);
  widget.setAttribute('width', '100%');
  widget.setAttribute('height', '460');
  widget.className = 'chat-frame';
  box.append(widget);

  if (!document.querySelector('script[data-widgetbot]')) {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@widgetbot/html-embed';
    script.async = true;
    script.dataset.widgetbot = 'true';
    document.head.append(script);
  }

  if (config.invite) {
    const link = document.createElement('a');
    link.href = config.invite;
    link.className = 'chat-link';
    link.rel = 'noopener';
    link.target = '_blank';
    link.textContent = 'Відкрити чат у Discord';
    box.append(link);
  }

  $('chat-stamp').textContent = 'Discord';
  renderedChatKey = key;
}

// Останні успішно завантажені дані. Транзієнтний збій мережі не має стирати
// вже показані ліміти/курси до порожнього стану.
let lastLimits = null;
let lastRates = null;
let lastHistory = null;
let lastVersion = null;
let loadedHistoryStamp = null;

async function refresh() {
  const [limitsRes, ratesRes, versionRes, chatRes] = await Promise.all([
    loadJson('data/limits.json'),
    loadJson('data/rates.json'),
    loadJson('version.json'),
    loadJson('chat.json'),
  ]);

  if (limitsRes.status === 'ok') lastLimits = limitsRes.data;
  if (ratesRes.status === 'ok') lastRates = ratesRes.data;
  if (versionRes.status === 'ok') lastVersion = versionRes.data;

  // Історія важка (десятки/сотні КБ) і змінюється лише разом із новим збором.
  // Перечитуємо її лише коли змінився rates.fetchedAt (а не щохвилини).
  const ratesStamp = lastRates?.fetchedAt ?? null;
  if (ratesStamp !== null && ratesStamp !== loadedHistoryStamp) {
    const historyRes = await loadJson('data/history.json');
    if (historyRes.status === 'ok') {
      lastHistory = historyRes.data;
      loadedHistoryStamp = ratesStamp;
    }
  }

  renderLimits(lastLimits, limitsRes.status === 'error' && !lastLimits);
  renderRates(lastRates, lastHistory, ratesRes.status === 'error' && !lastRates);
  renderChat(chatRes.status === 'ok' ? chatRes.data : null);

  const updated = lastLimits?.fetchedAt || lastRates?.fetchedAt;
  $('updated').textContent = formatStamp(updated);
  $('version').textContent = lastVersion?.commit ? `Версія: ${String(lastVersion.commit).slice(0, 7)}` : '—';

  const stale = updated && Date.now() - new Date(updated).getTime() > 3 * 3_600_000;
  if (stale) {
    $('updated').textContent = `${formatStamp(updated)} (дані застарілі)`;
  }
}

refresh();
setInterval(refresh, 60_000);
