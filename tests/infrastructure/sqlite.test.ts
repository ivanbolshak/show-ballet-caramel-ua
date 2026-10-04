import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '@/infrastructure/sqlite/connection';
import { loadConfig } from '@/infrastructure/config';
import { createMigratedDb } from '../support/db';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

function migrated(): Db {
  const fixture = createMigratedDb();
  const db = openDatabase(fixture.path);
  cleanups.push(fixture.cleanup, () => db.close());
  return db;
}

describe('sqlite connection', () => {
  it('applies the agreed PRAGMA set', () => {
    const db = migrated();
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('synchronous', { simple: true })).toBe(2); // FULL
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('busy_timeout', { simple: true })).toBe(5000);
  });

  it('refuses to create a missing database file', () => {
    expect(() => openDatabase('/nonexistent-dir/caramel.db')).toThrow();
  });
});

describe('schema', () => {
  it('has every table except dbmate bookkeeping declared STRICT', () => {
    const db = migrated();
    const tables = db
      .prepare(
        "SELECT name, strict FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name NOT LIKE 'sqlite_%'",
      )
      .all() as Array<{ name: string; strict: number }>;
    const userTables = tables.filter((t) => t.name !== 'schema_migrations');
    expect(userTables.map((t) => t.name)).toContain('app_meta');
    expect(userTables.filter((t) => t.strict !== 1).map((t) => t.name)).toEqual([]);
  });

  it('rejects a value of the wrong type in a STRICT table', () => {
    const db = migrated();
    db.exec('CREATE TABLE typed (n INTEGER NOT NULL) STRICT');
    expect(() => db.prepare('INSERT INTO typed (n) VALUES (?)').run('not a number')).toThrow(
      /cannot store TEXT value in INTEGER column/,
    );
  });
});

describe('loadConfig', () => {
  it('strips the sqlite: prefix shared with dbmate', () => {
    expect(loadConfig({ DATABASE_URL: 'sqlite:./data/caramel.db' })).toEqual({
      databasePath: './data/caramel.db',
    });
  });

  it('accepts the absolute sqlite:/// form', () => {
    expect(loadConfig({ DATABASE_URL: 'sqlite:///data/caramel.db' })).toEqual({
      databasePath: '/data/caramel.db',
    });
  });

  it('fails loudly without DATABASE_URL or with a foreign scheme', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: 'postgres://x' })).toThrow(/sqlite:/);
  });
});
