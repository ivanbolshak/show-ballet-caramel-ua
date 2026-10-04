# Runbook: деплой Caramel на Contabo VPS

Образ збирає GitHub Actions (job `image` у `.github/workflows/ci.yml`) і публікує його в GHCR з тегами `sha-<commit>` і `main`. На VPS **образ ніколи не збирається**, див. ADR 0002: там виконуються лише `pull` і `up -d`.

## Перед першим продом (обов'язково, один раз)

- [ ] `uname -m` на VPS показує `x86_64`. CI збирає `linux/amd64`. Якщо там `aarch64`, спершу зміни `platforms` у workflow.
- [ ] Drill проти справжнього R2 пройдено:
  1. Створи R2 API token з доступом лише до бакета бекапів.
  2. Поклади в `.env.r2-drill` (gitignored): `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`, `LITESTREAM_REGION=auto`, `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`, `LITESTREAM_PATH=dev/caramel`.
  3. `make restore-drill TARGET=r2`. Скрипт відмовиться працювати, якщо префікс не `dev/…`.
  4. Прибери `dev/caramel` з бакета або постав на префікс `dev/` lifecycle-правило.
  5. Запиши результат нижче, у «Журнал drill».
- [ ] На VPS є Docker із Compose v2.

## Разове налаштування VPS

1. Створи fine-grained PAT лише з `read:packages`. Пакет GHCR приватний, якщо приватний репозиторій.
2. `docker login ghcr.io -u <github-user>` (пароль — PAT).
3. Скопіюй на VPS у теку `/srv/caramel` лише `docker-compose.yml` і `.env`. Вихідний код там не потрібен.
4. У `.env` на VPS:
   - `CARAMEL_IMAGE=ghcr.io/<owner>/caramel`
   - `IMAGE_TAG=sha-<commit>`
   - `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT`, `LITESTREAM_REGION=auto`
   - `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`
   - `LITESTREAM_PATH=prod/caramel`

## Перший деплой

```sh
cd /srv/caramel
docker compose pull
ALLOW_EMPTY_DB=1 docker compose up -d     # лише цього разу: репліки ще немає
docker compose ps                          # app → healthy
docker compose logs app | grep entrypoint  # "ALLOW_EMPTY_DB=1: створюю нову порожню БД"
```

Після першого старту `ALLOW_EMPTY_DB` більше **не задаємо** (і не кладемо в `.env`).

## Звичайний деплой

```sh
cd /srv/caramel
sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=sha-<commit>/' .env
docker compose pull && docker compose up -d
docker compose ps   # app → healthy
```

## Відкат

Те саме з попереднім `sha-<commit>`. Міграції dbmate застосовуються вперед. Якщо нова версія вже змінила схему, відкат образу без `dbmate rollback` може не працювати, тож перевір `migrations/` між двома тегами.

## Якщо контейнер не стартує

- `[entrypoint] БД немає ні на volume, ні в репліці` — volume порожній, і бекапу за `LITESTREAM_PATH` немає. Перевір шлях і ключі в `.env`. **Не** став `ALLOW_EMPTY_DB=1`, доки не переконаєшся, що бекапу справді немає, інакше почнеш нову порожню базу.
- `s3: list generations ... connection refused / AccessDenied` — endpoint або ключі. Перевір `.env`.

## Журнал drill

| Дата | Ціль | Тег образу | Restore + старт, с | Хто |
|---|---|---|---|---|
| | | | | |
