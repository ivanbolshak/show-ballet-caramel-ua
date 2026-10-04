// HTTP-шар: єдина відповідальність — маршрут і код відповіді.
// Бізнес-логіки тут немає за dependency rule.
export const healthRoute = {
  method: 'GET' as const,
  url: '/health',
  handler: async () => ({ status: 'ok' }),
};
