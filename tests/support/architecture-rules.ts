import { dirname, join, relative, resolve, sep } from 'node:path';

// Dependency rule Clean. Дзеркало .claude/rules/clean-layers.md: міняти обидва разом.
// Чистий модуль без vitest: його беруть і tests/architecture.test.ts, і hook
// .claude/hooks/check-layer-imports (Node запускає цей файл напряму, тож лише стирабельний TS).
export type Layer = 'domain' | 'application' | 'infrastructure' | 'composition' | 'app';

export const allowedLayers: Record<Layer, Layer[]> = {
  domain: ['domain'],
  application: ['domain', 'application'],
  infrastructure: ['domain', 'application', 'infrastructure'],
  composition: ['domain', 'application', 'infrastructure', 'composition'],
  app: ['composition', 'app'],
};

// Зовнішні пакети, прив'язані до шару. Решта пакетів (і node:*) у domain/application заборонені.
export const packageOwners: Array<{ match: RegExp; layers: Layer[] }> = [
  { match: /^better-sqlite3$/, layers: ['infrastructure'] },
  { match: /^(next|react|react-dom)(\/|$)/, layers: ['app'] },
];
const pureLayers: Layer[] = ['domain', 'application'];

const IMPORT_RE = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;

// Файли-конвенції Next у корені src/ (instrumentation.ts) — частина шару app.
const rootAppFiles = new Set(['instrumentation.ts']);

function layerOf(src: string, absPath: string): Layer | undefined {
  const rel = relative(src, absPath);
  if (rootAppFiles.has(rel)) return 'app';
  const top = rel.split(sep)[0];
  return top && top in allowedLayers ? (top as Layer) : undefined;
}

// Порушення в одному файлі src/. source — повний вміст або фрагмент (new_string з Edit).
export function fileViolations(src: string, file: string, source: string): string[] {
  const found: string[] = [];
  const from = layerOf(src, file);
  if (!from) return [`${relative(src, file)}: файл поза відомими шарами`];
  for (const m of source.matchAll(IMPORT_RE)) {
    const spec = (m[1] ?? m[2] ?? m[3])!;
    const where = `${relative(src, file)} → ${spec}`;
    if (spec.startsWith('@/') || spec.startsWith('.')) {
      const target = spec.startsWith('@/') ? join(src, spec.slice(2)) : resolve(dirname(file), spec);
      const to = layerOf(src, target);
      if (!to) found.push(`${where}: імпорт поза src/`);
      else if (!allowedLayers[from].includes(to)) found.push(`${where}: ${from} не може імпортувати ${to}`);
      continue;
    }
    const owner = packageOwners.find((o) => o.match.test(spec));
    if (owner && !owner.layers.includes(from)) found.push(`${where}: пакет дозволено лише в ${owner.layers.join(', ')}`);
    else if (!owner && pureLayers.includes(from)) found.push(`${where}: ${from} не імпортує зовнішніх пакетів`);
  }
  return found;
}

export function violations(src: string, files: string[], read: (f: string) => string): string[] {
  return files.flatMap((f) => fileViolations(src, f, read(f)));
}
