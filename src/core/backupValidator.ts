import type {
  Note,
  Project,
  ScheduleEvent,
  ScheduleTemplate,
  Task,
} from './types.ts';

export interface ValidatedBackup {
  schema_version: number;
  exported_at: string;
  data: {
    schedule_templates: ScheduleTemplate[];
    schedule_events: ScheduleEvent[];
    notes: Note[];
    projects: Project[];
    tasks: Task[];
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asInt(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`Invalid integer for "${field}".`);
  }
  return value;
}

function asNullableInt(value: unknown, field: string): number | null {
  if (value === null || value === undefined) return null;
  return asInt(value, field);
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid string for "${field}".`);
  }
  return value;
}

function asNullableString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  return asString(value, field);
}

/**
 * Parses and validates a Hate Planner JSON backup string.
 * Normalizes missing Phase 1 fields (e.g. `parent_task_id`), removes dangling FK references,
 * and orders parent tasks ahead of subtasks so SQLite foreign-key inserts always succeed.
 */
export function parseAndValidateBackup(rawJson: string): ValidatedBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON syntax.');
  }

  if (!isRecord(parsed) || !isRecord(parsed.data)) {
    throw new Error('Backup JSON must contain a top-level "data" object.');
  }

  const data = parsed.data;
  const requiredArrays = [
    'schedule_templates',
    'schedule_events',
    'notes',
    'projects',
    'tasks',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      throw new Error(`Backup "data.${key}" must be an array.`);
    }
  }

  const templates: ScheduleTemplate[] = (data.schedule_templates as unknown[]).map((row, i) => {
    if (!isRecord(row)) throw new Error(`Invalid schedule_templates[${i}].`);
    const dow = asInt(row.day_of_week, `schedule_templates[${i}].day_of_week`);
    if (dow < 0 || dow > 6) {
      throw new Error(`schedule_templates[${i}].day_of_week must be between 0 and 6.`);
    }
    return {
      id: asInt(row.id, `schedule_templates[${i}].id`),
      title: asString(row.title, `schedule_templates[${i}].title`),
      day_of_week: dow,
      start_time: asString(row.start_time, `schedule_templates[${i}].start_time`),
      end_time: asString(row.end_time, `schedule_templates[${i}].end_time`),
      color: typeof row.color === 'string' && row.color ? row.color : '#2563eb',
      category: typeof row.category === 'string' ? row.category : '',
    };
  });

  const templateIds = new Set(templates.map((t) => t.id));

  const projects: Project[] = (data.projects as unknown[]).map((row, i) => {
    if (!isRecord(row)) throw new Error(`Invalid projects[${i}].`);
    return {
      id: asInt(row.id, `projects[${i}].id`),
      title: asString(row.title, `projects[${i}].title`),
      deadline: asNullableString(row.deadline, `projects[${i}].deadline`),
      color: typeof row.color === 'string' && row.color ? row.color : '#2563eb',
    };
  });

  const projectIds = new Set(projects.map((p) => p.id));

  const events: ScheduleEvent[] = (data.schedule_events as unknown[]).map((row, i) => {
    if (!isRecord(row)) throw new Error(`Invalid schedule_events[${i}].`);
    const rawTplId = asNullableInt(row.template_id, `schedule_events[${i}].template_id`);
    return {
      id: asInt(row.id, `schedule_events[${i}].id`),
      template_id: rawTplId !== null && templateIds.has(rawTplId) ? rawTplId : null,
      title: asString(row.title, `schedule_events[${i}].title`),
      start_at: asString(row.start_at, `schedule_events[${i}].start_at`),
      end_at: asString(row.end_at, `schedule_events[${i}].end_at`),
    };
  });

  const eventIds = new Set(events.map((e) => e.id));

  const rawTasks: Task[] = (data.tasks as unknown[]).map((row, i) => {
    if (!isRecord(row)) throw new Error(`Invalid tasks[${i}].`);
    const rawProjectId = asNullableInt(row.project_id, `tasks[${i}].project_id`);
    const rawParentId = asNullableInt(row.parent_task_id, `tasks[${i}].parent_task_id`);
    const rawDone = row.is_done === 1 || row.is_done === true ? 1 : 0;
    const rawWeight =
      typeof row.weight === 'number' && Number.isFinite(row.weight) && row.weight >= 1
        ? Math.round(row.weight)
        : 1;
    return {
      id: asInt(row.id, `tasks[${i}].id`),
      project_id: rawProjectId !== null && projectIds.has(rawProjectId) ? rawProjectId : null,
      parent_task_id: rawParentId,
      title: asString(row.title, `tasks[${i}].title`),
      is_done: rawDone,
      due_date: asNullableString(row.due_date, `tasks[${i}].due_date`),
      weight: rawWeight,
      completed_at: asNullableString(row.completed_at, `tasks[${i}].completed_at`),
    };
  });

  const taskIds = new Set(rawTasks.map((t) => t.id));
  const sanitizedTasks: Task[] = rawTasks.map((t) => ({
    ...t,
    parent_task_id:
      t.parent_task_id !== null && t.parent_task_id !== t.id && taskIds.has(t.parent_task_id)
        ? t.parent_task_id
        : null,
  }));

  // Ensure parent tasks are inserted before subtasks to satisfy self-referencing FK constraints.
  const orderedTasks = [
    ...sanitizedTasks.filter((t) => t.parent_task_id === null),
    ...sanitizedTasks.filter((t) => t.parent_task_id !== null),
  ];

  const notes: Note[] = (data.notes as unknown[]).map((row, i) => {
    if (!isRecord(row)) throw new Error(`Invalid notes[${i}].`);
    const rawEventId = asNullableInt(row.linked_event_id, `notes[${i}].linked_event_id`);
    const rawTplId = asNullableInt(row.linked_template_id, `notes[${i}].linked_template_id`);
    return {
      id: asInt(row.id, `notes[${i}].id`),
      content: asString(row.content, `notes[${i}].content`),
      created_at: asString(row.created_at, `notes[${i}].created_at`),
      updated_at: asString(row.updated_at, `notes[${i}].updated_at`),
      linked_event_id: rawEventId !== null && eventIds.has(rawEventId) ? rawEventId : null,
      linked_template_id: rawTplId !== null && templateIds.has(rawTplId) ? rawTplId : null,
    };
  });

  return {
    schema_version: typeof parsed.schema_version === 'number' ? parsed.schema_version : 1,
    exported_at: typeof parsed.exported_at === 'string' ? parsed.exported_at : 'Unknown',
    data: {
      schedule_templates: templates,
      schedule_events: events,
      notes,
      projects,
      tasks: orderedTasks,
    },
  };
}
