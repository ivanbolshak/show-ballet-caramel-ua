import { loadConfig, type Config, type Env } from '@/infrastructure/config';

// Конфіг читається й перевіряється один раз на старті сервера: src/instrumentation.ts → bootstrap().
// Зберігається в globalThis, а не в змінній модуля: Next може завантажити instrumentation
// і route handlers як окремі екземпляри модуля в тому самому процесі.
const store = globalThis as typeof globalThis & { __caramelConfig?: Config };

export function bootstrap(env?: Env): Config {
  store.__caramelConfig = loadConfig(env);
  return store.__caramelConfig;
}

export function startupConfig(): Config {
  if (!store.__caramelConfig) {
    throw new Error('Конфіг не ініціалізовано: bootstrap() має викликатися з src/instrumentation.ts на старті');
  }
  return store.__caramelConfig;
}

// Для src/instrumentation.ts. Next 16 на помилку в register() лише логує "Failed to prepare server"
// і лишає процес живим (усі запити → 500), тому виходимо явно. У контейнері це зупиняє
// Litestream -exec, і деплой бачить падіння, а не тихий 500.
export function bootstrapOrExit(): void {
  try {
    bootstrap();
  } catch (error) {
    console.error(`[startup] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
