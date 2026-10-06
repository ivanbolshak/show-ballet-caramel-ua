import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/health/route';
import { bootstrap } from '@/composition/startup';
import { closeSharedDatabase } from '@/infrastructure/sqlite/connection';
import { createMigratedDb } from '../support/db';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/health', () => {
  it('returns 200 when the migrated database is reachable', async () => {
    const fixture = createMigratedDb();
    bootstrap({ DATABASE_URL: fixture.url });
    try {
      const res = GET();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok', db: 'ok' });
    } finally {
      closeSharedDatabase(fixture.path);
      fixture.cleanup();
    }
  });

  it('returns 503 without leaking the reason when the database file is missing', async () => {
    bootstrap({ DATABASE_URL: 'sqlite:/nonexistent-dir/caramel.db' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'degraded', db: 'down' });
    expect(log).toHaveBeenCalledOnce();
  });
});
