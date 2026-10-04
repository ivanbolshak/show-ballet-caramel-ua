import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dbmate = join(process.cwd(), 'node_modules', '.bin', 'dbmate');

// Свіжа файлова БД зі справжніми міграціями. :memory: не підходить: WAL на ній не вмикається.
export function createMigratedDb(): { path: string; url: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'caramel-test-'));
  const path = join(dir, 'test.db');
  const url = `sqlite:${path}`;
  execFileSync(dbmate, ['--url', url, '--migrations-dir', './migrations', '--no-dump-schema', 'up'], {
    stdio: 'pipe',
  });
  return { path, url, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
