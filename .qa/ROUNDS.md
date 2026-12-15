# Історія раундів

## Раунд 1 — 2026-12-15 (завершено)

**Перевірені сторінки й функції:** `/` (увесь розділ лімітів, курсів, чату, футера); конвеєр і `collect.mjs` — лише читання коду.

**Тести:**
- unit (`npm test`): 12 виконано, 12 успішних (після виправлення). До виправлення: 11/11 + 1 нова, що впала.
- E2E (Playwright, read-only, Chrome): 11 виконано. До деплою favicon: 10 успішних, 1 невдалий (консольна 404), геометрія 6/6. **Після деплою (`5cde68e`): 11/11 passed.**

**Нові підтверджені дефекти:** QA-001 (P2), QA-002 (P3). Деталі — DEFECTS.md.

**Виправлення:**
- QA-001 — `lib.js`, `app.js`, `index.html` (кеш `?v=14`), `test.js` (регресійний тест). Коміт `ee77130`.
- QA-002 — `favicon.svg` (новий), `index.html` (`<link rel="icon">`), `.woodpecker.yml` (`cp favicon.svg`). Коміт `f8bc637`.
- PR #1 -> `5cde68e` (merge), задеплоєно в прод (`deployedAt 2026-12-15T19:07:26Z`).

**Змінені файли:** `lib.js`, `app.js`, `index.html`, `test.js`, `.woodpecker.yml`, `favicon.svg`, `playwright.config.mjs`, `e2e/site.spec.mjs`, `package.json`, `package-lock.json`, `.qa/*`, `.gitignore`.

**Регресійні тести:** `test.js` — «direction не називає зміною…»; E2E — 11 тестів.

**Повторне тестування:** на проді після деплою — 11/11 passed; `version.json` = `5cde68e0199ec36d4db57b263d8346ec60a66cbf`; `favicon.svg` 200.

**Невирішено / блокери:** немає. Непокрите — COVERAGE.md / QUEUE.md.

**Коміти/PR:** усі зміни раунду 1 в `main` (merge commit `5cde68e`).
