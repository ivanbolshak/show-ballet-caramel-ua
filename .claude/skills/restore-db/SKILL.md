---
name: restore-db
description: Відновлює SQLite-базу Caramel з репліки Litestream (Cloudflare R2) або репетирує відновлення локально через scripts/restore-drill.sh. Use when база порожня чи зіпсована після деплою; контейнер app не стартує з «[entrypoint] БД немає ні на volume, ні в репліці»; треба відрепетирувати відновлення (restore drill); питають, як у цьому проєкті працює Litestream restore.
allowed-tools: Read, Grep, Bash(scripts/restore-drill.sh --target local), Bash(make restore-drill), Bash(docker compose ls), Bash(docker volume ls)
---

# Відновлення БД з бекапу Litestream

Окремої команди restore тут немає. Відновлення — це старт контейнера з порожнім volume:
`docker/entrypoint.sh` сам робить `litestream restore -if-replica-exists`, далі міграції й застосунок.
Нічого з цього не переписувати в чат, читати першоджерела:
- репетиція: `scripts/restore-drill.sh` (кроки 0–5 у коментарях і `step`-рядках);
- прод: `docs/runbook-deploy.md`, розділи «Відновлення з бекапу» та «Якщо контейнер не стартує».

## 0. Режим
- [ ] З'ясувати, де проблема: локально, `make prod-local` чи VPS. Не ясно — спитати, не вгадувати.
- [ ] Репетиція або питання «як це працює» → A. Втрачені/зіпсовані дані на VPS → B.

## A. Репетиція (безпечна, лише проєкти `caramel-drill*`)
- [ ] Docker запущений: `docker compose ls`.
- [ ] `scripts/restore-drill.sh --target local` (те саме, що `make restore-drill`).
- [ ] Успіх — останній рядок `[drill] OK: target=local …`. Будь-який `[drill] ПОМИЛКА` — показати
      рядок і зупинитись. Не обходити перевірку правкою скрипта.
- [ ] `--target r2` — лише на прохання користувача, з машини розробника, не з VPS. Скрипт пише
      в R2, тому перед запуском спитати. `.env.r2-drill` не читати (секрети), префікс `dev/` перевіряє сам скрипт.
- [ ] Запропонувати рядок у «Журнал drill» runbook: дата, ціль, тег, секунди restore + старт.

## B. Справжнє відновлення на VPS
- [ ] Діагноз за логами: `docker compose logs app | grep -E 'entrypoint|startup'`, зіставити з
      «Якщо контейнер не стартує». `[startup] DATABASE_URL …` — зламаний конфіг, restore не потрібен.
- [ ] `AccessDenied` / `connection refused` від s3 — ключі чи endpoint у `.env`, теж не restore.
- [ ] `grep -n LITESTREAM_PATH /srv/caramel/.env` → `prod/caramel`. Інший шлях — зупинитись і спитати.
- [ ] `grep -n ALLOW_EMPTY_DB /srv/caramel/.env` нічого не виводить. Виводить — див. Gotchas, п. 2.
- [ ] Спитати, чи зберегти копію поточного (зіпсованого) файлу БД для розбору, перш ніж знищувати volume.
- [ ] **СТОП.** Окремим повідомленням назвати точні команди (`docker compose down` без `-v`,
      `docker volume rm caramel_caramel-data`) і хост, дочекатися «ok, go». Без нього далі не йти.
- [ ] Виконати розділ «Відновлення з бекапу» runbook по порядку. Без `-v`, без `ALLOW_EMPTY_DB`.
- [ ] Перевірити:
  - [ ] у логах є `[entrypoint] /data/caramel.db немає на volume, відновлюю з репліки prod/caramel`
        і **немає** `ALLOW_EMPTY_DB=1: створюю нову порожню БД`;
  - [ ] `curl -s 127.0.0.1:3000/api/health` → `{"status":"ok","db":"ok"}`;
  - [ ] користувач підтвердив, що очікувані дані (останні заявки) на місці.
- [ ] Не підмінювати `/data/caramel.db` у працюючому контейнері — лише через порожній volume.

## Gotchas
1. **`docker compose down -v` — лише в проєкті з префіксом `caramel-drill`.** `docker-compose.yml`
   задає `name: caramel`, тому і VPS, і `make prod-local` живуть у проєкті `caramel`. `down -v` без
   `-p caramel-drill…` знесе volume `caramel_caramel-data` з локальною БД `make prod-local`.
2. **Порожній volume без репліки й без `ALLOW_EMPTY_DB` — контейнер навмисно не стартує**
   (`docker/entrypoint.sh`, exit 1). Це захист, а не баг. Не «лагодити» його, прописуючи
   `ALLOW_EMPTY_DB=1` у `.env`: Compose підставить його і при наступній втраті volume мовчки
   стартує порожню базу, тобто втрату даних буде замасковано. Прапорець задається лише разово
   з оболонки на першому деплої, як у runbook.
3. **Drill проти R2 — лише префікс `dev/`.** `LITESTREAM_PATH` у `.env.r2-drill` має бути `dev/…`.
   Продові репліки `prod/caramel` drill не чіпає. Не «виправляти» відмову скрипта, підставивши prod-шлях.
4. **`make dev` без `DATABASE_URL` падає на dbmate ще до старту Next.** `npm run dev` =
   `db:migrate && next dev`, а dbmate бере `DATABASE_URL` з оточення чи `.env`. Помилка dbmate
   тут означає відсутній рядок у `.env`, а не втрачену БД. Restore не потрібен: сказати
   користувачеві, що додати в `.env` (сам `.env*` не редагувати).
