import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/instrumentation';
import { bootstrap, startupConfig } from '@/composition/startup';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Помилка конфігурації валить старт, а не перетворюється на 503 у health.
describe('bootstrap()', () => {
  it('throws on a missing DATABASE_URL', async () => {
    expect(() => bootstrap({})).toThrow(/DATABASE_URL/);
  });

  it('throws on a DATABASE_URL with a foreign scheme', async () => {
    expect(() => bootstrap({ DATABASE_URL: 'sqllite:/data/caramel.db' })).toThrow(/sqlite:/);
  });

  it('stores the validated config for request handlers', async () => {
    bootstrap({ DATABASE_URL: 'sqlite:/data/caramel.db' });
    expect(startupConfig()).toEqual({ databasePath: '/data/caramel.db' });
  });

  it('does nothing outside the Node.js runtime', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    vi.stubEnv('DATABASE_URL', '');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await register();
    expect(exit).not.toHaveBeenCalled();
  });
});

describe('register() in src/instrumentation.ts', () => {
  it('exits the process with code 1 on broken config', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('DATABASE_URL', 'sqllite:/data/caramel.db');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await register();
    expect(exit).toHaveBeenCalledWith(1);
    expect(log.mock.calls[0]?.[0]).toMatch(/^\[startup\] DATABASE_URL/);
  });

  it('does not exit on valid config', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('DATABASE_URL', 'sqlite:/data/caramel.db');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await register();
    expect(exit).not.toHaveBeenCalled();
    expect(startupConfig()).toEqual({ databasePath: '/data/caramel.db' });
  });

  it('does nothing outside the Node.js runtime', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    vi.stubEnv('DATABASE_URL', '');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await register();
    expect(exit).not.toHaveBeenCalled();
  });
});
