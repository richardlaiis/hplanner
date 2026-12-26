import type { ValidatedBackup } from '../core/backupValidator.ts';
import { toLocalDateString, toLocalIsoString } from '../core/timeUtils.ts';
import { getDb } from './client.ts';
import {
  listAllEvents,
  listAllTasks,
  listNotes,
  listProjects,
  listTemplates,
} from './repositories.ts';

export interface BackupCounts {
  templates: number;
  events: number;
  notes: number;
  projects: number;
  tasks: number;
}

export async function buildBackupJson(): Promise<{
  filename: string;
  json: string;
  counts: BackupCounts;
}> {
  const [schedule_templates, schedule_events, notes, projects, tasks] = await Promise.all([
    listTemplates(),
    listAllEvents(),
    listNotes(),
    listProjects(),
    listAllTasks(),
  ]);

  const now = new Date();
  const payload: ValidatedBackup = {
    schema_version: 2,
    exported_at: toLocalIsoString(now),
    data: {
      schedule_templates,
      schedule_events,
      notes,
      projects,
      tasks,
    },
  };

  return {
    filename: `hate-planner-backup-${toLocalDateString(now)}.json`,
    json: JSON.stringify(payload, null, 2),
    counts: {
      templates: schedule_templates.length,
      events: schedule_events.length,
      notes: notes.length,
      projects: projects.length,
      tasks: tasks.length,
    },
  };
}

export function triggerJsonDownload(filename: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Restores all 5 tables from a validated backup payload, preserving original IDs and relationships.
 * Deletes existing rows in child-to-parent order and re-inserts in parent-to-child order.
 */
export async function restoreFromBackup(backup: ValidatedBackup): Promise<BackupCounts> {
  const db = await getDb();
  const { schedule_templates, schedule_events, notes, projects, tasks } = backup.data;

  // 1. Clear tables in child-to-parent order
  await db.execute('DELETE FROM notes');
  await db.execute('DELETE FROM tasks WHERE parent_task_id IS NOT NULL');
  await db.execute('DELETE FROM tasks');
  await db.execute('DELETE FROM schedule_events');
  await db.execute('DELETE FROM projects');
  await db.execute('DELETE FROM schedule_templates');

  // 2. Insert in parent-to-child order, preserving IDs
  for (const tpl of schedule_templates) {
    await db.execute(
      `INSERT INTO schedule_templates (id, title, day_of_week, start_time, end_time, color, category)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tpl.id, tpl.title, tpl.day_of_week, tpl.start_time, tpl.end_time, tpl.color, tpl.category]
    );
  }

  for (const proj of projects) {
    await db.execute(
      `INSERT INTO projects (id, title, deadline, color)
       VALUES ($1, $2, $3, $4)`,
      [proj.id, proj.title, proj.deadline, proj.color]
    );
  }

  for (const evt of schedule_events) {
    await db.execute(
      `INSERT INTO schedule_events (id, template_id, title, start_at, end_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [evt.id, evt.template_id, evt.title, evt.start_at, evt.end_at]
    );
  }

  for (const task of tasks) {
    await db.execute(
      `INSERT INTO tasks (id, project_id, parent_task_id, title, is_done, due_date, weight, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        task.id,
        task.project_id,
        task.parent_task_id,
        task.title,
        task.is_done,
        task.due_date,
        task.weight,
        task.completed_at,
      ]
    );
  }

  for (const note of notes) {
    await db.execute(
      `INSERT INTO notes (id, content, created_at, updated_at, linked_event_id, linked_template_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        note.id,
        note.content,
        note.created_at,
        note.updated_at,
        note.linked_event_id,
        note.linked_template_id,
      ]
    );
  }

  return {
    templates: schedule_templates.length,
    events: schedule_events.length,
    notes: notes.length,
    projects: projects.length,
    tasks: tasks.length,
  };
}
