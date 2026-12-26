import type Database from '@tauri-apps/plugin-sql';
import { toLocalIsoString } from '../core/timeUtils.ts';

interface Migration {
  version: number;
  description: string;
  statements: readonly string[];
}

/**
 * Strictly additive migrations. Never modify or drop existing columns destructively.
 */
const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: 'Initial 5-table schema for Phase 1 MVP and Phase 2 extensibility',
    statements: [
      `CREATE TABLE IF NOT EXISTS schedule_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#2563eb',
        category TEXT NOT NULL DEFAULT ''
      )`,
      `CREATE TABLE IF NOT EXISTS schedule_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        template_id INTEGER NULL REFERENCES schedule_templates(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        start_at TEXT NOT NULL,
        end_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        linked_event_id INTEGER NULL REFERENCES schedule_events(id) ON DELETE SET NULL,
        linked_template_id INTEGER NULL REFERENCES schedule_templates(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        deadline TEXT NULL,
        color TEXT NOT NULL DEFAULT '#2563eb'
      )`,
      `CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NULL REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
        due_date TEXT NULL,
        weight INTEGER NOT NULL DEFAULT 1,
        completed_at TEXT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_schedule_templates_day
        ON schedule_templates (day_of_week, start_time)`,
      `CREATE INDEX IF NOT EXISTS idx_schedule_events_start
        ON schedule_events (start_at)`,
      `CREATE INDEX IF NOT EXISTS idx_notes_template
        ON notes (linked_template_id)`,
      `CREATE INDEX IF NOT EXISTS idx_notes_event
        ON notes (linked_event_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tasks_project
        ON tasks (project_id, is_done)`,
    ],
  },
  {
    version: 2,
    description: 'Add additive parent_task_id column to tasks for 2-level nested checklists',
    statements: [
      `ALTER TABLE tasks
        ADD COLUMN parent_task_id INTEGER NULL REFERENCES tasks(id) ON DELETE CASCADE`,
      `CREATE INDEX IF NOT EXISTS idx_tasks_parent
        ON tasks (parent_task_id)`,
    ],
  },
];

export async function runMigrations(db: Database): Promise<void> {
  await db.execute('PRAGMA foreign_keys = ON');
  await db.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`
  );

  const appliedRows = await db.select<{ version: number }[]>(
    'SELECT version FROM schema_migrations'
  );
  const appliedVersions = new Set(appliedRows.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    for (const statement of migration.statements) {
      await db.execute(statement);
    }

    await db.execute(
      'INSERT INTO schema_migrations (version, applied_at) VALUES ($1, $2)',
      [migration.version, toLocalIsoString(new Date())]
    );
  }
}
