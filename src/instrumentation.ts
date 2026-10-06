// Next викликає register() один раз на старті сервера, до першого запиту.
// Зламаний або відсутній DATABASE_URL зупиняє процес (див. bootstrapOrExit).
export async function register(): Promise<void> {
  // NEXT_RUNTIME — константа, яку Next підставляє під час збірки, а не конфіг застосунку
  // (виняток із правила «process.env лише в config.ts»). Динамічний import прибирає
  // Node-only код з Edge-збірки.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { bootstrapOrExit } = await import('@/composition/startup');
  bootstrapOrExit();
}
