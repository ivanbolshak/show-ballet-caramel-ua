# Caramel — сайт шоу-балету

Сайт шоу-балету. Перша фіча — заявка на замовлення виступу (див. `SPEC.md`).
Розробник один. Патерн — Clean: залежності спрямовані всередину, до `domain`.

## Стек

Node 24 · TypeScript · Next.js full-stack (сторінки + route handlers, окремого бекенду немає) ·
SQLite (better-sqlite3, WAL, лише STRICT-таблиці) · міграції dbmate · бекап Litestream → Cloudflare R2 ·
Docker Compose на Contabo VPS · npm · Vitest. Чому так — `docs/adr/0002-nextjs-sqlite-clean.md`.

## Шари і dependency rule

→ `.claude/rules/clean-layers.md` (активується на `src/**`). Джерело правил у коді —
`tests/support/architecture-rules.ts`. Його беруть `tests/architecture.test.ts` (порушення валить `make test`) і
hook `.claude/hooks/check-layer-imports` (PreToolUse на Write|Edit, блокує порушення ще до запису).

## Команди

- `make dev` — міграції dbmate до `./data/caramel.db` і `next dev` на :3000.
- `make test` — усі тести (Vitest).
- `make build` — продакшн-збірка Next.
- `make prod-local` — продовий образ локально, з S3-емулятором замість R2.
- `make restore-drill` — бекап → знищення volume → restore (`TARGET=local` або `TARGET=r2`).

Деплой — `docs/runbook-deploy.md`. Образ збирає CI, на VPS лише `pull` і `up -d`.

## Правила

- Секрети лише в `.env` (не комітиться). Шаблон — `.env.example`.
- env читається і перевіряється один раз на старті, у `src/infrastructure/config.ts` (виклик — `src/instrumentation.ts` → `bootstrap()`). Зламаний конфіг зупиняє процес з кодом 1; 503 у health означає лише недоступну БД.
- Рішення, що змінюють архітектуру, фіксуються в `docs/adr/`.
- `.env.example` не редагувати з сесії: запис блокує правило `Edit(.env.*)` з user-рівня. Файл створює й змінює користувач вручну. Просто скажи, що додати.
- Кожна нова таблиця — `STRICT`. Тест `tests/infrastructure/sqlite.test.ts` падає на нестрогій таблиці.
- Міграції лише через dbmate (`migrations/*.sql`, `-- migrate:up` / `-- migrate:down`). Застосунок схему не створює.
- `docker compose down -v` дозволений лише в drill під окремим ім'ям проєкту (`-p caramel-drill…`, так робить `scripts/restore-drill.sh`). У проєкті `caramel` (`make prod-local`, VPS) — лише після явного «ok, go» від користувача.
- SQLite — один процес-записувач. Не масштабувати `app` за межі однієї репліки й не запускати два середовища з одним `LITESTREAM_PATH`.

## Відкриті рішення (не вигадувати, запитати)

- Лінтер і форматер: не знаю, потрібне рішення.
- Доступ до БД поверх better-sqlite3 (ORM, SQL-білдер чи сирий SQL): не знаю, потрібне рішення.
- Автентифікація адмінки: не знаю, потрібне рішення.
- Домен, reverse proxy і TLS (Caddy чи Cloudflare Tunnel): не знаю, потрібне рішення.
- Сховище файлів сайту (порт FileStorage, R2): з'явиться разом із фічею, якій потрібні файли.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
