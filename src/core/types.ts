export interface ScheduleTemplate {
  id: number;
  title: string;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday (matches Date.prototype.getDay()) */
  day_of_week: number;
  /** "HH:MM" 24-hour local time */
  start_time: string;
  /** "HH:MM" 24-hour local time */
  end_time: string;
  color: string;
  category: string;
}

export interface ScheduleEvent {
  id: number;
  template_id: number | null;
  title: string;
  /** ISO 8601 local timestamp, e.g. "2026-12-26T14:00:00" */
  start_at: string;
  /** ISO 8601 local timestamp, e.g. "2026-12-26T15:30:00" */
  end_at: string;
}

export interface Note {
  id: number;
  content: string;
  created_at: string;
  updated_at: string;
  linked_event_id: number | null;
  linked_template_id: number | null;
}

export interface Project {
  id: number;
  title: string;
  deadline: string | null;
  color: string;
}

export interface Task {
  id: number;
  project_id: number | null;
  parent_task_id: number | null;
  title: string;
  is_done: 0 | 1;
  due_date: string | null;
  weight: number;
  completed_at: string | null;
}

export type ContextPhase = 'active' | 'before_buffer' | 'after_buffer';

export interface ContextMatch {
  kind: 'event' | 'template' | 'inbox';
  phase: ContextPhase | null;
  event: ScheduleEvent | null;
  template: ScheduleTemplate | null;
  linkedEventId: number | null;
  linkedTemplateId: number | null;
  label: string | null;
}

export interface ResolveContextOptions {
  preBufferMinutes?: number;
  postBufferMinutes?: number;
}
