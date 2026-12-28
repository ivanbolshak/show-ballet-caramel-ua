import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { violations as check } from './support/architecture-rules';

// Таблиці шарів і пакетів — у tests/support/architecture-rules.ts (їх же бере hook check-layer-imports).
const SRC = resolve(process.cwd(), 'src');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

function violations(files: string[], read: (f: string) => string = (f) => readFileSync(f, 'utf8')): string[] {
  return check(SRC, files, read);
}

describe('architecture: Clean dependency rule', () => {
  it('src/ has no forbidden imports', () => {
    expect(violations(walk(SRC))).toEqual([]);
  });

  it('catches the violations it is supposed to catch', () => {
    const fake: Record<string, string> = {
      [join(SRC, 'app/x/route.ts')]: "import { openDatabase } from '@/infrastructure/sqlite/connection';",
      [join(SRC, 'domain/order.ts')]: "import { z } from 'zod';",
      [join(SRC, 'application/uc.ts')]: "export * from '../infrastructure/config';",
      [join(SRC, 'composition/c.ts')]: "const m = await import('better-sqlite3');",
    };
    const out = violations(Object.keys(fake), (f) => fake[f]!);
    expect(out).toHaveLength(4);
  });
});
