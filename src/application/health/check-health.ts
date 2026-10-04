import type { HealthProbe } from '@/application/ports/health-probe';

export type HealthReport =
  | { status: 'ok'; db: 'ok' }
  | { status: 'degraded'; db: 'down'; reason: string };

export function checkHealth(probe: HealthProbe): HealthReport {
  try {
    const result = probe.check();
    if (result.ok) return { status: 'ok', db: 'ok' };
    return { status: 'degraded', db: 'down', reason: result.reason };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { status: 'degraded', db: 'down', reason };
  }
}
