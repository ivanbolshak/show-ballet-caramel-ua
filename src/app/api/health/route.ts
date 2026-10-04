import { container } from '@/composition/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Interface-шар: лише виклик use case і код відповіді.
// Причина збою йде в лог, а не у відповідь: шляхи й деталі БД не віддаємо назовні.
export function GET(): Response {
  const report = container().checkHealth();
  if (report.status === 'ok') return Response.json(report);
  console.error(`[health] db down: ${report.reason}`);
  return Response.json({ status: report.status, db: report.db }, { status: 503 });
}
