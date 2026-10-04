import type { HealthProbe, ProbeResult } from '@/application/ports/health-probe';
import type { Db } from '@/infrastructure/sqlite/connection';

export class SqliteHealthProbe implements HealthProbe {
  constructor(private readonly connect: () => Db) {}

  check(): ProbeResult {
    const db = this.connect();
    const one = db.prepare('SELECT 1 AS one').get() as { one: number } | undefined;
    if (one?.one !== 1) return { ok: false, reason: 'SELECT 1 повернув неочікуване значення' };
    const mode = db.pragma('journal_mode', { simple: true });
    if (mode !== 'wal') return { ok: false, reason: `journal_mode=${String(mode)}, очікувався wal` };
    return { ok: true };
  }
}
