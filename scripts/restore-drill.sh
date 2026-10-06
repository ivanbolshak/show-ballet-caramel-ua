#!/usr/bin/env bash
# Учбова тривога для бекапу: записати → знищити volume → відновити з репліки → звірити,
# потім негативний сценарій: порожній volume, репліки немає, ALLOW_EMPTY_DB не задано → старт має впасти.
#
#   scripts/restore-drill.sh --target local   # S3-емулятор із docker-compose.local.yml
#   scripts/restore-drill.sh --target r2      # справжній R2, ключі в .env.r2-drill, лише префікс dev/
#
# Працює в окремому compose-проєкті caramel-drill, тож volume з make prod-local не чіпає.
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET=local
while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET="${2:-}"; shift 2 ;;
    *) echo "usage: $0 [--target local|r2]" >&2; exit 2 ;;
  esac
done

die() { echo "[drill] ПОМИЛКА: $*" >&2; exit 1; }
step() { echo; echo "[drill] $*"; }

case "$TARGET" in
  local)
    FILES=(-f docker-compose.yml -f docker-compose.local.yml)
    export DRILL_PATH="local/caramel-drill"
    ;;
  r2)
    [ -f .env.r2-drill ] || die "немає .env.r2-drill (ключі R2-токена з доступом лише до бакета бекапів)"
    DRILL_PATH="$(grep -E '^LITESTREAM_PATH=' .env.r2-drill | tail -1 | cut -d= -f2- | tr -d '"'"'"' ')"
    case "$DRILL_PATH" in
      dev/*) ;;
      *) die "LITESTREAM_PATH у .env.r2-drill має починатися з dev/ (зараз: '${DRILL_PATH}'). Продові репліки drill не чіпає." ;;
    esac
    export DRILL_PATH
    FILES=(-f docker-compose.yml -f docker-compose.r2-drill.yml)
    ;;
  *) die "невідома ціль '$TARGET' (local|r2)" ;;
esac

export CARAMEL_IMAGE=caramel-local IMAGE_TAG=drill
# Drill працює лише у власних Compose-проєктах caramel-drill*. Тоді down -v фізично
# не може зачепити volume від make prod-local (проєкт caramel).
DRILL_PROJECT=caramel-drill
PROD_PROJECT=caramel-drill-prod
for p in "$DRILL_PROJECT" "$PROD_PROJECT"; do
  case "$p" in caramel-drill*) ;; *) die "проєкт '$p' не з префіксом caramel-drill — відмовляюсь" ;; esac
done
DC=(docker compose -p "$DRILL_PROJECT" "${FILES[@]}")
VOLUME="${DRILL_PROJECT}_caramel-data"

# Чистий продовий файл без override. Кожна перевірка — у тимчасовій теці, що повторює
# /srv/caramel на VPS: лише docker-compose.yml і .env поряд, тож Compose читає саме цей .env.
# Батьківська тека створюється тут, а не у vps_dir: та викликається в $(…), тобто в підоболонці.
VPS_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/caramel-drill-vps.XXXXXX")"
vps_dir() {
  local d; d="$(mktemp -d "$VPS_ROOT/vps.XXXXXX")"
  cp docker-compose.yml "$d/"
  printf '%s\n' "$@" > "$d/.env"
  echo "$d"
}
prod_flag() {
  docker compose -p "$PROD_PROJECT" --project-directory "$1" -f "$1/docker-compose.yml" \
    run --rm -T --no-deps --pull never --entrypoint printenv app ALLOW_EMPTY_DB 2>/dev/null
}
# Крок 1b: прапорець з оболонки доходить до контейнера, а без нього в контейнері 0.
check_1b() {
  [ "$(ALLOW_EMPTY_DB=1 prod_flag "$1")" = "1" ] && [ "$(unset ALLOW_EMPTY_DB; prod_flag "$1")" = "0" ]
}

cleanup() {
  "${DC[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  docker compose -p "$PROD_PROJECT" -f docker-compose.yml down -v --remove-orphans >/dev/null 2>&1 || true
}
trap 'cleanup; rm -rf "$VPS_ROOT"' EXIT

drop_app_volume() {
  "${DC[@]}" stop app >/dev/null
  "${DC[@]}" rm -f app >/dev/null
  docker volume rm "$VOLUME" >/dev/null
}

sql() { "${DC[@]}" exec -T app node -e "
  const D = require('better-sqlite3');
  const db = new D('/data/caramel.db', { fileMustExist: true });
  $1
"; }

step "0/5 чищу попередній прогін (префікс ${DRILL_PATH})"
cleanup

started=$(date +%s)
step "1/5 перший старт з ALLOW_EMPTY_DB=1"
ALLOW_EMPTY_DB=1 "${DC[@]}" up -d --build --wait app

step "1b/5 чистий docker-compose.yml без override: ALLOW_EMPTY_DB доходить до контейнера"
check_1b "$(vps_dir)" || die "у продовому compose: ALLOW_EMPTY_DB=1 з оболонки має дати 1, без нього — 0"
echo "[drill] продовий compose: ALLOW_EMPTY_DB=1 → 1, не задано → 0"
# Самоперевірка: забутий у .env на VPS ALLOW_EMPTY_DB=1 крок 1b мусить помітити.
if check_1b "$(vps_dir 'ALLOW_EMPTY_DB=1')"; then
  die "крок 1b не помітив ALLOW_EMPTY_DB=1, забутий у .env поряд із продовим compose"
fi
echo "[drill] забутий ALLOW_EMPTY_DB=1 у .env крок 1b ловить"

TOKEN="drill-$(date +%s)-$RANDOM"
sql "db.prepare(\"INSERT INTO app_meta (key, value) VALUES ('restore_drill', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value\").run('$TOKEN');"
echo "[drill] записав app_meta.restore_drill = $TOKEN"

step "2/5 чекаю, поки Litestream відвантажить WAL"
sleep 10

step "3/5 знищую volume застосунку"
drop_app_volume

step "4/5 старт без ALLOW_EMPTY_DB: має відновитися з репліки"
restore_from=$(date +%s)
ALLOW_EMPTY_DB=0 "${DC[@]}" up -d --wait app
GOT="$(sql "process.stdout.write(db.prepare(\"SELECT value FROM app_meta WHERE key = 'restore_drill'\").pluck().get() ?? '')")"
[ "$GOT" = "$TOKEN" ] || die "після restore очікував '$TOKEN', отримав '$GOT'"
echo "[drill] рядок пережив знищення volume, restore + старт за $(( $(date +%s) - restore_from )) с"

step "5/5 негатив: порожній volume, неіснуючий префікс, без прапорця → старт має впасти"
drop_app_volume
if "${DC[@]}" run --rm --no-deps \
    -e ALLOW_EMPTY_DB=0 -e "LITESTREAM_PATH=${DRILL_PATH}/does-not-exist-${TOKEN}" app >/dev/null 2>&1; then
  die "контейнер стартував із порожньою БД без ALLOW_EMPTY_DB"
fi
echo "[drill] відмовився стартувати, як і треба"

step "OK: target=${TARGET}, префікс=${DRILL_PATH}, тег=${IMAGE_TAG}, усього $(( $(date +%s) - started )) с"
