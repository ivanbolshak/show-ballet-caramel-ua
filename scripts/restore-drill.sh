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
DC=(docker compose -p caramel-drill "${FILES[@]}")
VOLUME=caramel-drill_caramel-data

cleanup() { "${DC[@]}" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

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
