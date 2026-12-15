# Поточний стан аудиту

- Репозиторій: https://github.com/Od11n/valuta (CI: https://ci.vallhalla.pp.ua/repos/Od11n/valuta)
- Прод: https://vallhalla.pp.ua/
- Локальна робоча копія: `...\плейрайт агент\valuta`
- Раунд: **1** (див. ROUNDS.md)
- Гілка: `qa/direction-lookback` → PR #1 (https://github.com/Od11n/valuta/pull/1)
- `main` не змінювався напряму (правило README: лише через PR).

## Виконано в раунді 1
1. Карта функціональності (FUNCTIONALITY.md).
2. Unit-тести `lib.js`: 12/12. Дефект P2 `direction()` виправлено, регресійний тест є.
3. Playwright (read-only) налаштовано: 11 тестів, 6 вʼюпортів.
4. Знайдено P3: `/favicon.ico` → 404 (консольна помилка). Виправлення: `favicon.svg`
   + `<link rel="icon">` + копіювання в `.woodpecker.yml`.

## Не виконано / блокери
- **Деплой.** Виправлення favicon працюватиме на проді лише після push у `main` через PR
  і прогону `deploy` у CI. Поки не злито, E2E-тест на консольні помилки **очікувано падає**.
- **PR №1 злиття** — за правилами README, рішення за власником.
- Не перевірено: темна тема, адаптивний розбір по скриншотах (AI-аналіз), стан при
  помилці API, дія cron `collect` (лише читання коду).

## Наступний крок
Див. QUEUE.md. Якщо PR №1 злито і задеплоєно — перезапустити `npx playwright test`
і очікувати 11/11 (включно з консоллю без 404).

## Відновлення роботи
1. Прочитати цей файл і DEFECTS.md.
2. `git -C valuta fetch && git -C valuta status` — переконатися, що гілка актуальна.
3. `npm ci` (або `npm install`), `npm test -- --allow-direct`.
4. `npx playwright test` (потрібен встановлений Chrome).
5. Оновити ROUNDS.md і цей файл після кожного раунду.
