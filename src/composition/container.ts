import { checkHealth, type HealthReport } from '@/application/health/check-health';
import { startupConfig } from '@/composition/startup';
import { sharedDatabase } from '@/infrastructure/sqlite/connection';
import { SqliteHealthProbe } from '@/infrastructure/sqlite/sqlite-health-probe';

export type Container = {
  checkHealth(): HealthReport;
};

// Збирає use case з адаптерами на кожен виклик. Це дешево: нові тут лише легкі об'єкти,
// з'єднання з БД береться з кешу sharedDatabase, а конфіг з того, що перевірено на старті.
// Недоступна БД дає db: 'down' (503). Помилка конфігурації сюди не доходить, бо валить старт.
export function container(): Container {
  const { databasePath } = startupConfig();
  return {
    checkHealth: () => checkHealth(new SqliteHealthProbe(() => sharedDatabase(databasePath))),
  };
}
