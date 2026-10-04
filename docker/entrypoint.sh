#!/bin/sh
# Порядок старту: restore → міграції → застосунок під наглядом Litestream.
set -eu

DB=/data/caramel.db

if [ ! -f "$DB" ]; then
  echo "[entrypoint] $DB немає на volume, відновлюю з репліки ${LITESTREAM_PATH:-?}"
  # -if-replica-exists: якщо бекапу немає, код 0. Помилка доступу до сховища валить скрипт.
  litestream restore -if-replica-exists "$DB"
fi

if [ ! -f "$DB" ]; then
  if [ "${ALLOW_EMPTY_DB:-0}" != "1" ]; then
    echo "[entrypoint] БД немає ні на volume, ні в репліці. Відмовляюсь стартувати з порожньою базою." >&2
    echo "[entrypoint] Якщо це справді перший деплой, запусти один раз з ALLOW_EMPTY_DB=1." >&2
    exit 1
  fi
  echo "[entrypoint] ALLOW_EMPTY_DB=1: створюю нову порожню БД"
fi

dbmate --migrations-dir /app/migrations --no-dump-schema up

# Litestream стає PID 1: реплікує WAL і запускає застосунок як дочірній процес.
# Якщо застосунок падає, контейнер теж зупиняється, тож без бекапу він не працює.
exec litestream replicate -exec "node server.js"
