# Runbook: деплой Caramel на Contabo VPS

Образ збирає GitHub Actions (job `image` у `.github/workflows/ci.yml`) і публікує його в GHCR з тегами `sha-<commit>` і `main`. На VPS **образ ніколи не збирається**, див. ADR 0002: там виконуються лише `pull` і `up -d`.

> **Сайт після деплою публічно недоступний.** `app` слухає лише `127.0.0.1:3000`, а reverse proxy, домен і TLS ще не вирішені (відкрите рішення в `CLAUDE.md`). Перевірити роботу можна тільки з самого VPS: `curl -s 127.0.0.1:3000/api/health`.

## Перед першим продом (обов'язково, один раз)

- [ ] `uname -m` на VPS показує `x86_64`. CI збирає `linux/amd64`. Якщо там `aarch64`, спершу зміни `platforms` у workflow.
- [ ] Drill проти справжнього R2 пройдено:
  1. Створи R2 API token з доступом лише до бакета бекапів.
  2. Поклади в `.env.r2-drill` (gitignored): `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`, `LITESTREAM_REGION=auto`, `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`, `LITESTREAM_PATH=dev/caramel`.
  3. `make restore-drill TARGET=r2` **на машині розробника, не на VPS**. Скрипт працює лише у власних Compose-проєктах `caramel-drill` і `caramel-drill-prod`, тож його `down -v` не дотягнеться до volume проєкту `caramel`. Він відмовиться працювати, якщо префікс не `dev/…`.
  4. Прибери `dev/caramel` з бакета або постав на префікс `dev/` lifecycle-правило.
  5. Запиши результат нижче, у «Журнал drill».
- [ ] На VPS є Docker із Compose v2.

## Разове налаштування VPS

1. Створи токен GitHub для читання образу:
   1. Спершу спробуй **fine-grained PAT** з доступом `read:packages`.
   2. Якщо `docker login` на кроці 2 провалиться, створи **classic PAT** з тим самим scope `read:packages`.
   Пакет GHCR приватний, якщо приватний репозиторій.
2. `docker login ghcr.io -u <github-user>` (пароль — PAT).
3. Скопіюй на VPS у теку `/srv/caramel` лише `docker-compose.yml` і `.env`. Вихідний код там не потрібен.
4. У `.env` на VPS:
   - `CARAMEL_IMAGE=ghcr.io/<owner>/caramel`
   - `IMAGE_TAG=sha-<commit>`
   - `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT`, `LITESTREAM_REGION=auto`
   - `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`
   - `LITESTREAM_PATH=prod/caramel`
5. `chmod 600 /srv/caramel/.env`. У файлі ключі R2.

## Перший деплой

```sh
cd /srv/caramel
docker compose pull
ALLOW_EMPTY_DB=1 docker compose up -d --wait   # лише цього разу: репліки ще немає
docker compose logs app | grep entrypoint      # "ALLOW_EMPTY_DB=1: створюю нову порожню БД"
curl -s 127.0.0.1:3000/api/health              # {"status":"ok","db":"ok"}
```

`--wait` чекає, поки healthcheck стане `healthy`, і повертає ненульовий код, якщо цього не сталося. Звичайний `docker compose ps` одразу після `up -d` показав би `starting` (у healthcheck `start_period: 20s`).

Після першого старту `ALLOW_EMPTY_DB` більше **не задаємо** (і не кладемо в `.env`). Одразу перевір:

- [ ] `grep -n ALLOW_EMPTY_DB /srv/caramel/.env` нічого не виводить. Compose читає `.env` для підстановки, тож забутий там `ALLOW_EMPTY_DB=1` після втрати volume мовчки дасть порожню базу.
- [ ] `docker compose config | grep ALLOW_EMPTY_DB` показує `ALLOW_EMPTY_DB: "0"`.

## Звичайний деплой

```sh
cd /srv/caramel
TAG=sha-<commit>
grep -q '^IMAGE_TAG=' .env || echo "СТОП: у .env немає рядка IMAGE_TAG=, sed нічого не змінить"
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$TAG/" .env
docker compose config | grep 'image:'          # має закінчуватися на :$TAG, а не :main
docker compose pull && docker compose up -d --wait
```

Якщо в `.env` немає рядка `IMAGE_TAG=` (або він закоментований), `sed` мовчки нічого не змінить, а Compose візьме `:main`. Тому вище стоять перевірки: `grep` до заміни і `docker compose config` після.

## Відкат

1. Подивись, чи нова версія додала міграції: порівняй `migrations/` між двома тегами (`git diff <старий>..<новий> -- migrations/`).
2. **Нових міграцій немає.** Просто перемкни `IMAGE_TAG` на попередній `sha-<commit>`, як у «Звичайному деплої».
3. **Нові міграції є.** Відкочувати їх треба **новим** образом, до перемикання тегу. У старому образі немає `down`-частини нових міграцій.
   ```sh
   docker compose stop app
   # по одному запуску на кожну міграцію, яку додала нова версія:
   docker compose run --rm --no-deps --entrypoint dbmate app \
     --migrations-dir /app/migrations --no-dump-schema rollback
   # потім перемкнути IMAGE_TAG на старий і:
   docker compose pull && docker compose up -d --wait
   ```
   Після старту перевір `docker compose logs app | grep -E 'Applying|Applied'`: старий образ не має застосовувати нічого нового.

## Відновлення з бекапу

Restore робиться **лише через перезапуск із порожнім volume**. Entrypoint сам відновлює БД з R2 до старту застосунку.

```sh
cd /srv/caramel
docker compose down                     # без -v
docker volume rm caramel_caramel-data
docker compose up -d --wait             # без ALLOW_EMPTY_DB
docker compose logs app | grep entrypoint
```

**Не підмінюй `/data/caramel.db` при працюючому контейнері.** Застосунок тримає відкрите з'єднання до старого файлу і далі віддаватиме дані, яких на диску вже немає. Litestream при цьому реплікуватиме незрозуміло що.

## Якщо контейнер не стартує

- `[startup] DATABASE_URL …` — конфіг застосунку зламаний, процес вийшов з кодом 1 ще до першого запиту. `DATABASE_URL` задає `docker-compose.yml` (`sqlite:/data/caramel.db`). Перевір, чи хтось не перевизначив його.
- `[entrypoint] БД немає ні на volume, ні в репліці` — volume порожній, і бекапу за `LITESTREAM_PATH` немає. Перевір шлях і ключі в `.env`. **Не** став `ALLOW_EMPTY_DB=1`, доки не переконаєшся, що бекапу справді немає, інакше почнеш нову порожню базу.
- `s3: list generations ... connection refused / AccessDenied` — endpoint або ключі. Перевір `.env`.

## Журнал drill

| Дата | Ціль | Тег образу | Restore + старт, с | Хто |
|---|---|---|---|---|
| | | | | |
