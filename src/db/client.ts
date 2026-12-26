import Database from '@tauri-apps/plugin-sql';
import { appDataDir, join } from '@tauri-apps/api/path';
import { runMigrations } from './migrations.ts';

const DB_FILENAME = 'hate_planner.db';

let dbPromise: Promise<Database> | null = null;
let resolvedDbPath: string | null = null;

export async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const dataDir = await appDataDir();
      const fullPath = await join(dataDir, DB_FILENAME);
      resolvedDbPath = fullPath;

      const db = await Database.load(`sqlite:${fullPath}`);
      await runMigrations(db);
      return db;
    })();
  }
  return dbPromise;
}

export function getResolvedDbPath(): string | null {
  return resolvedDbPath;
}
