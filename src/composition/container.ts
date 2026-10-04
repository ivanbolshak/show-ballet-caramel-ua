import { checkHealth, type HealthReport } from '@/application/health/check-health';
import { loadConfig, type Env } from '@/infrastructure/config';
import { sharedDatabase } from '@/infrastructure/sqlite/connection';
import { SqliteHealthProbe } from '@/infrastructure/sqlite/sqlite-health-probe';

export type Container = {
  checkHealth(): HealthReport;
};

// Збирається ліниво на кожен виклик: next build не відкриває БД,
// а помилка конфігурації стає 503 у health, а не падінням процесу.
export function container(env?: Env): Container {
  return {
    checkHealth: () =>
      checkHealth(
        new SqliteHealthProbe(() => sharedDatabase(loadConfig(env).databasePath)),
      ),
  };
}
