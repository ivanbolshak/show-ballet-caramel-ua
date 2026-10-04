-- migrate:up
-- Службова таблиця каркаса: дає перевірці STRICT реальний об'єкт
-- і місце для restore-drill. Кожна нова таблиця теж має бути STRICT.
CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

-- migrate:down
DROP TABLE app_meta;
