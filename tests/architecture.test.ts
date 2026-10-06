import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// Dependency rule Clean. Дзеркало .claude/rules/clean-layers.md: міняти обидва разом.
type Layer = 'domain' | 'application' | 'infrastructure' | 'composition' | 'app';

const allowedLayers: Record<Layer, Layer[]> = {
  domain: ['domain'],
  application: ['domain', 'application'],
  infrastructure: ['domain', 'application', 'infrastructure'],
  composition: ['domain', 'application', 'infrastructure', 'composition'],
  app: ['composition', 'app'],
};

// Зовнішні пакети, прив'язані до шару. Решта пакетів (і node:*) у domain/application заборонені.
const packageOwners: Array<{ match: RegExp; layers: Layer[] }> = [
  { match: /^better-sqlite3$/, layers: ['infrastructure'] },
  { match: /^(next|react|react-dom)(\/|$)/, layers: ['app'] },
];
const pureLayers: Layer[] = ['domain', 'application'];

const SRC = resolve(process.cwd(), 'src');
const IMPORT_RE = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

// Файли-конвенції Next у корені src/ (instrumentation.ts) — частина шару app.
const rootAppFiles = new Set(['instrumentation.ts']);

function layerOf(absPath: string): Layer | undefined {
  const rel = relative(SRC, absPath);
  if (rootAppFiles.has(rel)) return 'app';
  const top = rel.split(sep)[0];
  return top && top in allowedLayers ? (top as Layer) : undefined;
}

export function violations(files: string[], read: (f: string) => string = (f) => readFileSync(f, 'utf8')): string[] {
  const found: string[] = [];
  for (const file of files) {
    const from = layerOf(file);
    if (!from) {
      found.push(`${relative(SRC, file)}: файл поза відомими шарами`);
      continue;
    }
    for (const m of read(file).matchAll(IMPORT_RE)) {
      const spec = (m[1] ?? m[2] ?? m[3])!;
      const where = `${relative(SRC, file)} → ${spec}`;
      if (spec.startsWith('@/') || spec.startsWith('.')) {
        const target = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : resolve(dirname(file), spec);
        const to = layerOf(target);
        if (!to) found.push(`${where}: імпорт поза src/`);
        else if (!allowedLayers[from].includes(to)) found.push(`${where}: ${from} не може імпортувати ${to}`);
        continue;
      }
      const owner = packageOwners.find((o) => o.match.test(spec));
      if (owner && !owner.layers.includes(from)) found.push(`${where}: пакет дозволено лише в ${owner.layers.join(', ')}`);
      else if (!owner && pureLayers.includes(from)) found.push(`${where}: ${from} не імпортує зовнішніх пакетів`);
    }
  }
  return found;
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
