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
| `data/history.json` | історія точок `{ t, USD, EUR, CNY, BTC }` — по точці на кожен збір, до 5000 |
| `version.json` | маркер версії: `commit` (повний SHA) і `deployedAt` |

## Діаграми й напрямок курсу

- Кожен курс має лінію за останні 7 днів із заливкою під нею.
- Колір лінії та стрілка показують напрямок за останню добу: **зелена ▲** — виріс,
  **червона ▼** — впав, сіре «без змін» — рух менший за 0,05 %.
- Якщо історії ще немає, лінія не малюється — без вигаданих значень.
- Колектор пише точку на кожен збір (кожні 15 хв), тому криві наповнюються самі.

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

## Чат

Чат живе в Discord, а на сайті показується через безкоштовний віджет WidgetBot.
Секція з'являється **лише** коли в `chat.json` є валідні ID — інакше її не видно.

```json
{
  "provider": "discord",
  "serverId": "299881420891881473",
  "channelId": "355719584830980096",
  "invite": "https://discord.gg/ваше-запрошення"
}
```

Що потрібно зробити один раз:

1. Створити сервер у Discord (безкоштовно).
2. Запросити туди бота WidgetBot (кнопка «Invite» на widgetbot.io).
3. У Discord увімкнути Developer Mode → правою кнопкою на сервері та каналі → «Copy ID».
4. Вписати ID у `chat.json` — і задеплоїти.

Безкоштовний тариф WidgetBot: останні 30 повідомлень, вхід через Discord **або як гість**.
Telegram вбудувати як живий чат не можна (лише пости публічного каналу), тому обрано Discord.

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
- Курси — офіційні (НБУ) і CoinGecko; сайт не дає фінансових порад.
- Чат у MVP не входить: потребує постійного бекенду.
