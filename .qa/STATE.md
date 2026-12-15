# Поточний стан аудиту

- Репозиторій: https://github.com/Od11n/valuta (CI: https://ci.vallhalla.pp.ua/repos/Od11n/valuta)
- Прод: https://vallhalla.pp.ua/
- Прод віддає коміт `5cde68e` (merge PR #1), `deployedAt: 2026-12-15T19:07:26Z`.
- Локальна робоча копія: `...\плейрайт агент\valuta`, гілка `main` після `git pull`.
- Раунд: **1 завершено** (див. ROUNDS.md). Наступний — раунд 2.
- `main` змінюється лише через PR (правило README).

## Виконано в раунді 1
1. Карта функціональності (FUNCTIONALITY.md).
2. Unit-тести `lib.js`: 12/12. Дефект P2 `direction()` виправлено, регресійний тест є.
3. Playwright (read-only) налаштовано: 11 тестів, 6 вʼюпортів (360×800 … 1920×1080).
4. Знайдено P3: `/favicon.ico` → 404 (консольна помилка). Виправлено: `favicon.svg`
   + `<link rel="icon">` + копіювання в `.woodpecker.yml`.
5. PR #1 злито в `main` (коміт `5cde68e`), CI задеплоїв прод.
6. Після деплою `npx playwright test` на проді: **11/11 passed** (консоль і мережа чисті,
   `favicon.svg` → HTTP 200).

## Не виконано / блокери
- Немає. Не перевірено: темна тема, скриншоти/AI-аналіз, стан при помилці API,
  дія cron `collect` (лише читання коду). Див. QUEUE.md.

## Наступний крок
Раунд 2: див. QUEUE.md — скриншоти й AI-аналіз, темна тема, збій API через route,
кандидати з DEFECTS.md.

## Відновлення роботи
1. Прочитати цей файл і DEFECTS.md.
2. `git -C valuta fetch && git -C valuta status` — переконатися, що гілка актуальна.
3. `npm ci` (або `npm install`), `npm test -- --allow-direct`.
4. `npx playwright test` (потрібен встановлений Chrome, `danger-full-access`).
5. Оновити ROUNDS.md і цей файл після кожного раунду.
