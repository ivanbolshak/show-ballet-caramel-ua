import Database from 'better-sqlite3';

export type Db = Database.Database;

// Відкриває файл БД і ставить PRAGMA, які діють на з'єднання.
// fileMustExist: схему створює dbmate, застосунок не має мовчки створювати порожню БД.
export function openDatabase(path: string): Db {
  const db = new Database(path, { fileMustExist: true });
  const mode = db.pragma('journal_mode = WAL', { simple: true });
  if (mode !== 'wal') {
    db.close();
    throw new Error(`SQLite не перейшла в WAL (journal_mode=${String(mode)})`);
  }
  db.pragma('synchronous = FULL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

// Одне з'єднання на процес. globalThis переживає HMR у next dev.
const registry = globalThis as typeof globalThis & { __caramelDb?: Map<string, Db> };

export function sharedDatabase(path: string): Db {
  registry.__caramelDb ??= new Map();
  let db = registry.__caramelDb.get(path);
  if (!db?.open) {
    db = openDatabase(path);
    registry.__caramelDb.set(path, db);
  }
  return db;
}

export function closeSharedDatabase(path: string): void {
  registry.__caramelDb?.get(path)?.close();
  registry.__caramelDb?.delete(path);
}
