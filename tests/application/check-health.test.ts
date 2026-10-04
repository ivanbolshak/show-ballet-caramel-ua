import { describe, expect, it } from 'vitest';
import { checkHealth } from '@/application/health/check-health';

describe('checkHealth', () => {
  it('reports ok when the probe is ok', () => {
    expect(checkHealth({ check: () => ({ ok: true }) })).toEqual({ status: 'ok', db: 'ok' });
  });

  it('reports db down when the probe says not ok', () => {
    expect(checkHealth({ check: () => ({ ok: false, reason: 'nope' }) })).toEqual({
      status: 'degraded',
      db: 'down',
      reason: 'nope',
    });
  });

  it('turns a throwing probe into db down instead of throwing', () => {
    const report = checkHealth({
      check: () => {
        throw new Error('disk gone');
      },
    });
    expect(report).toEqual({ status: 'degraded', db: 'down', reason: 'disk gone' });
  });
});
