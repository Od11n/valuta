# Valuta

Сімейний сайт **https://vallhalla.pp.ua/** — ліміти OpenCode Go та курси валют
(UAH, USD, EUR, CNY, BTC).

**CI:** https://ci.vallhalla.pp.ua/repos/Od11n/valuta

## Що це

Статичний фронтенд без збірки плюс cron-конвеєр, який збирає дані у JSON.
Ключ OpenCode живе лише в секретах CI, у браузер не потрапляє.

## Структура

```
.
├── .woodpecker.yml        # конвеєр: deploy (push) + collect (cron)
├── .gitignore
├── README.md
├── index.html             # сторінка
├── app.js                 # рендер лімітів і курсів
├── lib.js                # чисті функції (їх перевіряють тести)
├── styles.css
├── test.js                # перевірки
├── package.json
└── collect.mjs            # збір: OpenCode /v1/usage, НБУ, CoinGecko
```

## Дані

| Файл | Зміст |
|---|---|
| `data/limits.json` | `{ fetchedAt, usage: { rolling, weekly, monthly } }` з `percent` і `resetsAt` |
| `data/rates.json` | курси НБУ (USD, EUR, CNY) + BTC (UAH, USD) |
| `data/history.json` | історія точок `{ t, USD, EUR, CNY, BTC }` для графіків |
| `data/usage.json` | історія відсотків лімітів `{ t, rolling, weekly, monthly }` — для прогнозу |
| `version.json` | маркер версії: `commit` (повний SHA) і `deployedAt` |

## Прогноз

За темпом останніх точок `usage.json` (метод найменших квадратів) сайт оцінює,
коли метр дійде до 100 %. Оцінка показується, лише якщо:

- є щонайменше 3 точки за останні 7 днів;
- вікно спостереження не коротше 6 годин;
- темп додатний (витрати зростають);
- прогнозована дата раніша за планове скидання.

Інакше рядок не показується, а в підписі чесно написано «замало історії». Колектор
пише не більше однієї точки на 10 хвилин, щоб темп не шумів.

## Джерела

- ліміти: `GET https://opencode.ai/inference/go/v1/usage`, Bearer-ключ service account `vallhalla-site` (право лише `Usage: Read`); ключ лежить у Doppler `nocodeit-training/dev` як `OPENCODE_API_KEY`, у CI — як секрет репозиторію;
- фіат: `https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json` (офіційний курс НБУ);
- біткоїн: `https://api.coingecko.com/api/v3/simple/price` (CoinGecko).

## Запуск тестів

```bash
npm test -- --allow-direct
```

За MASTER-PLAN §8 керовані тести мають іти через Local Test Scheduler (глобальний
ліміт 4 воркери). Поки планувальник не підключено, `test.js` технічно відмовляється
працювати без ознаки CI або явного `--allow-direct` і завершується з кодом 3.

## Конвеєр

| Крок | Коли | Що робить |
|---|---|---|
| `deploy` | push, manual | копіює статику в `/var/www/vallhalla`, пише `version.json` із SHA |
| `collect` | cron, manual | збирає ліміти й курси у `/var/www/vallhalla/data` |

Cron-завдання створюється в налаштуваннях репозиторію в CI (наприклад, кожні 15 хвилин).

## Кеш і версії

Домен іде через Cloudflare, який ставить `Cache-Control: max-age=14400` для JS/CSS.
Тому після змін у `app.js` або `lib.js` **піднімайте номер версії в двох місцях**:

- `index.html`: `<script type="module" src="app.js?v=N">`
- `app.js`: `import ... from './lib.js?v=N'`

Інакше частина браузерів тримає старий файл до 4 годин.

## Дисципліна злиття

- `main` змінюється лише через PR; прямий `git push origin main` заборонений.
- Тести й перевірки виконуються локально, CI лише публікує перевірений стан.
- `version.json` доказує, що production віддає саме цей коміт, а не просто 200.

## Межі

- Ліміти — з офіційного API, без сесійних хаків.
- Прогноз (коли з'явиться) — оцінка, не фінансова порада.
- Чат у MVP не входить: потребує постійного бекенду.
