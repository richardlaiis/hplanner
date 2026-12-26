import type {
  Note,
  Project,
  ScheduleEvent,
  ScheduleTemplate,
  Task,
} from '../core/types.ts';
import { getLocalDayBounds, toLocalIsoString } from '../core/timeUtils.ts';
import { getDb } from './client.ts';

// ---------------------------------------------------------------------------
// Schedule Templates
// ---------------------------------------------------------------------------

export interface CreateTemplateInput {
  title: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  color: string;
  category: string;
}

export async function listTemplates(): Promise<ScheduleTemplate[]> {
  const db = await getDb();
  return db.select<ScheduleTemplate[]>(
    `SELECT id, title, day_of_week, start_time, end_time, color, category
     FROM schedule_templates
     ORDER BY day_of_week ASC, start_time ASC, id ASC`
  );
}

export async function createTemplate(input: CreateTemplateInput): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    `INSERT INTO schedule_templates (title, day_of_week, start_time, end_time, color, category)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      input.title.trim(),
      input.day_of_week,
      input.start_time,
      input.end_time,
      input.color,
      input.category.trim(),
    ]
  );
  return Number(result.lastInsertId ?? 0);
}

export async function updateTemplate(id: number, input: CreateTemplateInput): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE schedule_templates
     SET title = $1, day_of_week = $2, start_time = $3, end_time = $4, color = $5, category = $6
     WHERE id = $7`,
    [
      input.title.trim(),
      input.day_of_week,
      input.start_time,
      input.end_time,
      input.color,
      input.category.trim(),
      id,
    ]
  );
}

export async function deleteTemplate(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM schedule_templates WHERE id = $1', [id]);
}

// ---------------------------------------------------------------------------
// Schedule Events (One-off / Single Schedule Instances)
// ---------------------------------------------------------------------------

export interface CreateEventInput {
  title: string;
  start_at: string;
  end_at: string;
  template_id?: number | null;
}

export async function listEventsForDate(date: Date): Promise<ScheduleEvent[]> {
  const db = await getDb();
  const { startIso, endIso } = getLocalDayBounds(date);
  return db.select<ScheduleEvent[]>(
    `SELECT id, template_id, title, start_at, end_at
     FROM schedule_events
     WHERE start_at < $1 AND end_at > $2
     ORDER BY start_at ASC, id ASC`,
    [endIso, startIso]
  );
}

export async function listAllEvents(): Promise<ScheduleEvent[]> {
  const db = await getDb();
  return db.select<ScheduleEvent[]>(
    `SELECT id, template_id, title, start_at, end_at
     FROM schedule_events
     ORDER BY start_at DESC, id DESC`
  );
}

export async function createEvent(input: CreateEventInput): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    `INSERT INTO schedule_events (template_id, title, start_at, end_at)
     VALUES ($1, $2, $3, $4)`,
    [input.template_id ?? null, input.title.trim(), input.start_at, input.end_at]
  );
  return Number(result.lastInsertId ?? 0);
}

export async function deleteEvent(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM schedule_events WHERE id = $1', [id]);
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export interface CreateNoteInput {
  content: string;
  linked_event_id: number | null;
  linked_template_id: number | null;
}

export async function listNotes(): Promise<Note[]> {
  const db = await getDb();
  return db.select<Note[]>(
    `SELECT id, content, created_at, updated_at, linked_event_id, linked_template_id
     FROM notes
     ORDER BY updated_at DESC, id DESC`
  );
}

export async function listNotesByTemplate(templateId: number): Promise<Note[]> {
  const db = await getDb();
  return db.select<Note[]>(
    `SELECT DISTINCT n.id, n.content, n.created_at, n.updated_at, n.linked_event_id, n.linked_template_id
     FROM notes n
     LEFT JOIN schedule_events e ON n.linked_event_id = e.id
     WHERE n.linked_template_id = $1 OR e.template_id = $1
     ORDER BY n.updated_at DESC, n.id DESC`,
    [templateId]
  );
}

export async function createNote(input: CreateNoteInput): Promise<number> {
  const db = await getDb();
  const nowIso = toLocalIsoString(new Date());
  const result = await db.execute(
    `INSERT INTO notes (content, created_at, updated_at, linked_event_id, linked_template_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [input.content, nowIso, nowIso, input.linked_event_id, input.linked_template_id]
  );
  return Number(result.lastInsertId ?? 0);
}

export async function updateNoteContent(id: number, content: string): Promise<void> {
  const db = await getDb();
  const nowIso = toLocalIsoString(new Date());
  await db.execute(
    `UPDATE notes
     SET content = $1, updated_at = $2
     WHERE id = $3`,
    [content, nowIso, id]
  );
}

export async function updateNoteLink(
  id: number,
  linkedEventId: number | null,
  linkedTemplateId: number | null
): Promise<void> {
  const db = await getDb();
  const nowIso = toLocalIsoString(new Date());
  await db.execute(
    `UPDATE notes
     SET linked_event_id = $1, linked_template_id = $2, updated_at = $3
     WHERE id = $4`,
    [linkedEventId, linkedTemplateId, nowIso, id]
  );
}

export async function deleteNote(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM notes WHERE id = $1', [id]);
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export interface CreateProjectInput {
  title: string;
  deadline: string | null;
  color: string;
}

export async function listProjects(): Promise<Project[]> {
  const db = await getDb();
  return db.select<Project[]>(
    `SELECT id, title, deadline, color
     FROM projects
     ORDER BY CASE WHEN deadline IS NULL OR deadline = '' THEN 1 ELSE 0 END ASC,
              deadline ASC,
              id DESC`
  );
}

export async function createProject(input: CreateProjectInput): Promise<number> {
  const db = await getDb();
  const cleanDeadline = input.deadline && input.deadline.trim() ? input.deadline.trim() : null;
  const result = await db.execute(
    `INSERT INTO projects (title, deadline, color)
     VALUES ($1, $2, $3)`,
    [input.title.trim(), cleanDeadline, input.color]
  );
  return Number(result.lastInsertId ?? 0);
}

export async function updateProject(id: number, input: CreateProjectInput): Promise<void> {
  const db = await getDb();
  const cleanDeadline = input.deadline && input.deadline.trim() ? input.deadline.trim() : null;
  await db.execute(
    `UPDATE projects
     SET title = $1, deadline = $2, color = $3
     WHERE id = $4`,
    [input.title.trim(), cleanDeadline, input.color, id]
  );
}

export async function deleteProject(id: number): Promise<void> {
  const db = await getDb();
  // Remove tasks owned by this project first so they do not become standalone tasks via ON DELETE SET NULL.
  await db.execute('DELETE FROM tasks WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM projects WHERE id = $1', [id]);
}

// ---------------------------------------------------------------------------
// Standalone & Project Tasks (2-level Checklist)
// ---------------------------------------------------------------------------

export interface CreateProjectTaskInput {
  project_id: number;
  parent_task_id?: number | null;
  title: string;
  due_date?: string | null;
  weight?: number;
}

export interface UpdateTaskInput {
  title: string;
  due_date: string | null;
  weight: number;
}

export async function listStandaloneTasks(): Promise<Task[]> {
  const db = await getDb();
  return db.select<Task[]>(
    `SELECT id, project_id, parent_task_id, title, is_done, due_date, weight, completed_at
     FROM tasks
     WHERE project_id IS NULL AND parent_task_id IS NULL
     ORDER BY is_done ASC, id DESC`
  );
}

export async function listAllTasks(): Promise<Task[]> {
  const db = await getDb();
  return db.select<Task[]>(
    `SELECT id, project_id, parent_task_id, title, is_done, due_date, weight, completed_at
     FROM tasks
     ORDER BY is_done ASC, id ASC`
  );
}

export async function listTasksByProject(projectId: number): Promise<Task[]> {
  const db = await getDb();
  return db.select<Task[]>(
    `SELECT id, project_id, parent_task_id, title, is_done, due_date, weight, completed_at
     FROM tasks
     WHERE project_id = $1
     ORDER BY is_done ASC, id ASC`,
    [projectId]
  );
}

export async function createStandaloneTask(title: string): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    `INSERT INTO tasks (project_id, parent_task_id, title, is_done, due_date, weight, completed_at)
     VALUES (NULL, NULL, $1, 0, NULL, 1, NULL)`,
    [title.trim()]
  );
  return Number(result.lastInsertId ?? 0);
}

export async function createProjectTask(input: CreateProjectTaskInput): Promise<number> {
  const db = await getDb();
  const parentId = input.parent_task_id ?? null;
  const dueDate = input.due_date && input.due_date.trim() ? input.due_date.trim() : null;
  const weight = Number.isFinite(input.weight) && (input.weight ?? 1) >= 1 ? Math.round(input.weight!) : 1;

  const result = await db.execute(
    `INSERT INTO tasks (project_id, parent_task_id, title, is_done, due_date, weight, completed_at)
     VALUES ($1, $2, $3, 0, $4, $5, NULL)`,
    [input.project_id, parentId, input.title.trim(), dueDate, weight]
  );

  // Adding a new open subtask re-opens its parent if the parent was marked done.
  if (parentId !== null) {
    await db.execute(
      `UPDATE tasks
       SET is_done = 0, completed_at = NULL
       WHERE id = $1`,
      [parentId]
    );
  }

  return Number(result.lastInsertId ?? 0);
}

export async function updateTask(id: number, input: UpdateTaskInput): Promise<void> {
  const db = await getDb();
  const dueDate = input.due_date && input.due_date.trim() ? input.due_date.trim() : null;
  const weight = Number.isFinite(input.weight) && input.weight >= 1 ? Math.round(input.weight) : 1;
  await db.execute(
    `UPDATE tasks
     SET title = $1, due_date = $2, weight = $3
     WHERE id = $4`,
    [input.title.trim(), dueDate, weight, id]
  );
}

export async function toggleTaskDone(id: number, isDone: boolean): Promise<void> {
  const db = await getDb();
  const completedAt = isDone ? toLocalIsoString(new Date()) : null;
  await db.execute(
    `UPDATE tasks
     SET is_done = $1, completed_at = $2
     WHERE id = $3`,
    [isDone ? 1 : 0, completedAt, id]
  );
}

async function syncParentTaskStatus(parentId: number): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ total: number; done: number | null }[]>(
    `SELECT COUNT(*) AS total, SUM(is_done) AS done
     FROM tasks
     WHERE parent_task_id = $1`,
    [parentId]
  );
  const summary = rows[0];
  if (!summary || summary.total === 0) return;

  const allDone = Number(summary.done ?? 0) === Number(summary.total);
  const completedAt = allDone ? toLocalIsoString(new Date()) : null;
  await db.execute(
    `UPDATE tasks
     SET is_done = $1, completed_at = $2
     WHERE id = $3`,
    [allDone ? 1 : 0, completedAt, parentId]
  );
}

export async function toggleProjectTaskDone(id: number, isDone: boolean): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ id: number; parent_task_id: number | null }[]>(
    'SELECT id, parent_task_id FROM tasks WHERE id = $1',
    [id]
  );
  const task = rows[0];
  if (!task) return;

  const completedAt = isDone ? toLocalIsoString(new Date()) : null;
  const doneVal = isDone ? 1 : 0;

  await db.execute(
    `UPDATE tasks
     SET is_done = $1, completed_at = $2
     WHERE id = $3`,
    [doneVal, completedAt, id]
  );

  if (task.parent_task_id === null) {
    // Cascade parent toggle to its direct subtasks.
    await db.execute(
      `UPDATE tasks
       SET is_done = $1, completed_at = $2
       WHERE parent_task_id = $3`,
      [doneVal, completedAt, id]
    );
  } else {
    // Recompute parent completion state from remaining siblings.
    await syncParentTaskStatus(task.parent_task_id);
  }
}

export async function deleteTask(id: number): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ parent_task_id: number | null }[]>(
    'SELECT parent_task_id FROM tasks WHERE id = $1',
    [id]
  );
  const parentId = rows[0]?.parent_task_id ?? null;

  await db.execute('DELETE FROM tasks WHERE parent_task_id = $1', [id]);
  await db.execute('DELETE FROM tasks WHERE id = $1', [id]);

  if (parentId !== null) {
    await syncParentTaskStatus(parentId);
  }
}
