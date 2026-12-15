# Поточний стан аудиту

- Репозиторій: https://github.com/Od11n/valuta (CI: https://ci.vallhalla.pp.ua/repos/Od11n/valuta)
- Прод: https://vallhalla.pp.ua/
- Прод віддає коміт `fd35f5f` (merge PR #5), задеплоєно (`deployedAt 2026-12-15T20:01:12Z`).
- Раунд: **3 завершено** (див. ROUNDS.md). Наступний — раунд 4.
- `main` змінюється лише через PR (правило README).

## Виконано в раунді 3
1. QA-006 (P2): `collect.mjs` більше не скидає історію до `[]` при пошкодженому `history.json`
   (строгий `parseHistory`/`readHistory`, `recordHistory`, guard `main`).
2. QA-007 (P3): `parsePercent` — `null`/`''`/NaN показуються як «—», від'ємні значення → 0.
3. QA-008 (P3, a11y): canvas-графіки отримали `role="img"` і `aria-label` (пара, курс, зміна за 7 днів).
4. Тести: unit **16/16** (5 нових), E2E новий `e2e/round3.spec.mjs` (3 тести).
   Разом E2E: **19/19 passed** на проді після деплою `fd35f5f`.
5. Кеш: `app.js?v=16`, `lib.js?v=16`.
6. PR #5 злито (`fd35f5f`), CI задеплоїв прод.

## Не виконано / блокери
- Немає блокерів.
- Не перевірено: фокус клавіатури й screen reader, продуктивність, реальний збій API на staging,
  дія cron `collect` end-to-end (окрім запуску скрипта з тимчасовою `DATA_DIR`), кандидат футера «Оновлено».

## Наступний крок
Раунд 4: див. QUEUE.md.

## Відновлення роботи
1. Прочитати цей файл і DEFECTS.md.
2. `git -C valuta fetch && git -C valuta status` — переконатися, що гілка актуальна.
3. `npm ci` (або `npm install`), `npm test -- --allow-direct`.
4. `npx playwright test` (потрібен встановлений Chrome, `danger-full-access`).
5. Оновити ROUNDS.md і цей файл після кожного раунду.
