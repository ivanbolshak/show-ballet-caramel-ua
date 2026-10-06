# ARCHITECTURE

Патерн — Clean. Один Next.js-застосунок, який рендерить сторінки й обробляє API в route handlers. Залежності спрямовані всередину, до `domain`. Рішення та їхні причини — `docs/adr/0002-nextjs-sqlite-clean.md`.

## Компоненти

```
Браузер
   │ HTTP (127.0.0.1:3000 на VPS; проксі/TLS — відкрите рішення)
   ▼
┌──────────────── контейнер app ─────────────────────────────┐
│ litestream replicate -exec "node server.js"   (PID 1)      │
│    │                                                        │
│    ├─ Next.js: src/app → composition → application          │
│    │                         └→ infrastructure ─┐           │
│    │                                            ▼           │
│    │                              /data/caramel.db (WAL)    │
│    └────── читає WAL ──────────────────────────┘            │
└────────────────────────────┬────────────────────────────────┘
                             │ S3 API
                             ▼
                Cloudflare R2  (префікс prod/…; локально — S3-емулятор)
```

## Шари

```
app  →  composition  →  infrastructure  →  application  →  domain
                     ↘──────────────────↗
```

- **domain** — сутності й правила. Нічого не імпортує ззовні.
- **application** — use cases і порти (інтерфейси на кшталт `HealthProbe`). Знає лише `domain`.
- **infrastructure** — адаптери портів: SQLite (`better-sqlite3`), конфіг з env.
- **composition** — збирає адаптери й use cases. Єдине місце, яке знає про всі шари.
- **app** — Next.js: сторінки й route handlers. Імпортує лише `composition`.

Правило з переліком дозволених імпортів — `.claude/rules/clean-layers.md`, перевірка — `tests/architecture.test.ts`.

## Старт процесу

1. Next викликає `register()` з `src/instrumentation.ts` один раз, до першого запиту.
2. `composition/startup.ts` → `bootstrap()` читає й перевіряє env через `infrastructure/config.ts` і зберігає конфіг.
3. Якщо конфіг зламаний, у лог іде `[startup] …` і процес завершується з кодом 1. Next 16 сам на помилку в `register()` процес не зупиняє, тому вихід явний.

## Потік запиту (на прикладі `GET /api/health`)

1. `src/app/api/health/route.ts` викликає `container().checkHealth()`.
2. `composition` збирає `SqliteHealthProbe` над спільним з'єднанням і передає його use case `checkHealth`.
3. `application/health/check-health.ts` питає порт `HealthProbe`, а вийняток перетворює на `db: 'down'`.
4. `infrastructure/sqlite` виконує `SELECT 1` і перевіряє `journal_mode=wal`.
5. Route віддає 200 або 503. 503 означає лише недоступну БД, бо помилка конфігурації сюди не доходить. Причина збою йде в лог, а не у відповідь.

## Дані

- Один файл SQLite: локально `./data/caramel.db`, у контейнері `/data/caramel.db` на named volume.
- Схему веде лише dbmate (`migrations/*.sql`). Застосунок відкриває файл з `fileMustExist` і схему не створює.
- Усі таблиці `STRICT`.
- Старт контейнера: restore з R2, якщо файлу немає → відмова, якщо бекапу теж немає і не задано `ALLOW_EMPTY_DB=1` → `dbmate up` → застосунок під Litestream.

## Структура тек

```
src/
  app/              Next.js (сторінки, route handlers)
  domain/
  application/      use cases, ports/
  infrastructure/   config.ts, sqlite/
  composition/      startup.ts (bootstrap), container.ts
  instrumentation.ts  хук старту Next → bootstrapOrExit()
migrations/         dbmate
tests/              application/, infrastructure/, app/, architecture.test.ts
docker/             entrypoint.sh
scripts/            restore-drill.sh
```

## Не визначено

- Автентифікація адмінки.
- Домен, reverse proxy і TLS.
- Доступ до БД поверх драйвера (ORM, білдер чи сирий SQL).
- Сховище файлів сайту.
