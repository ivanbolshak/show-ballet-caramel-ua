import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/health/route';
import { createMigratedDb } from '../support/db';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('GET /api/health', () => {
  it('returns 200 when the migrated database is reachable', async () => {
    const fixture = createMigratedDb();
    vi.stubEnv('DATABASE_URL', fixture.url);
    try {
      const res = GET();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok', db: 'ok' });
    } finally {
      fixture.cleanup();
    }
  });

  it('returns 503 without leaking the reason when the database is missing', async () => {
    vi.stubEnv('DATABASE_URL', 'sqlite:/nonexistent-dir/caramel.db');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'degraded', db: 'down' });
    expect(log).toHaveBeenCalledOnce();
  });

  it('returns 503 when DATABASE_URL is not set at all', () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(GET().status).toBe(503);
  });
});
