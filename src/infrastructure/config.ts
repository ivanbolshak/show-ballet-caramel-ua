// Єдине місце, де застосунок читає змінні оточення.
export type Config = {
  databasePath: string;
};

export type Env = Readonly<Record<string, string | undefined>>;

export function loadConfig(env: Env = process.env): Config {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задано (приклад: sqlite:./data/caramel.db)');
  if (!url.startsWith('sqlite:')) {
    throw new Error(`DATABASE_URL має починатися з "sqlite:", отримано "${url}"`);
  }
  const databasePath = url.slice('sqlite:'.length).replace(/^\/\/(?=\/)/, '');
  if (!databasePath) throw new Error('DATABASE_URL не містить шляху до файлу БД');
  return { databasePath };
}
