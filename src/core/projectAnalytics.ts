import type { Project, Task } from './types.ts';
import { pad2, toLocalDateString } from './timeUtils.ts';

export interface TaskWithSubtasks {
  task: Task;
  subtasks: Task[];
}

export interface ProjectProgress {
  completedWeight: number;
  totalWeight: number;
  percent: number;
  completedItems: number;
  totalItems: number;
}

export type DeadlineKind = 'none' | 'overdue' | 'today' | 'soon' | 'upcoming';

export interface DeadlineStatus {
  kind: DeadlineKind;
  daysRemaining: number | null;
  label: string;
}

export interface TrendPoint {
  dateStr: string;
  shortLabel: string;
  count: number;
  weightedCount: number;
}

export interface UpcomingDueTask {
  task: Task;
  projectTitle: string | null;
  projectColor: string;
  deadline: DeadlineStatus;
}

const MS_PER_DAY = 86_400_000;

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/**
 * Parses a "YYYY-MM-DD" or ISO timestamp string into local midnight Date.
 */
export function parseLocalDateOnly(dateInput: string | null): Date | null {
  if (!dateInput) return null;
  const trimmed = dateInput.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const result = new Date(year, month, day, 0, 0, 0, 0);
  if (Number.isNaN(result.getTime())) return null;
  return result;
}

function safeWeight(weight: number): number {
  return Number.isFinite(weight) && weight > 0 ? weight : 1;
}

/**
 * Builds a 2-level task tree (parent task -> direct subtasks) for a set of tasks.
 * Incomplete tasks are sorted ahead of completed tasks, preserving creation order within each group.
 */
export function buildProjectTaskTree(tasks: readonly Task[]): TaskWithSubtasks[] {
  const byId = new Map<number, Task>();
  for (const t of tasks) {
    byId.set(t.id, t);
  }

  const childrenMap = new Map<number, Task[]>();
  const topLevel: Task[] = [];

  for (const task of tasks) {
    if (task.parent_task_id !== null && byId.has(task.parent_task_id)) {
      const list = childrenMap.get(task.parent_task_id) ?? [];
      list.push(task);
      childrenMap.set(task.parent_task_id, list);
    } else {
      topLevel.push(task);
    }
  }

  const sortTasks = (a: Task, b: Task): number => {
    if (a.is_done !== b.is_done) return a.is_done - b.is_done;
    return a.id - b.id;
  };

  topLevel.sort(sortTasks);

  return topLevel.map((parent) => {
    const subtasks = [...(childrenMap.get(parent.id) ?? [])].sort(sortTasks);
    return { task: parent, subtasks };
  });
}

/**
 * Returns the leaf tasks (subtasks if a parent has subtasks, otherwise the parent itself)
 * to avoid double-counting parent + child progress.
 */
export function getLeafTasks(tasks: readonly Task[]): Task[] {
  const parentIdsWithChildren = new Set<number>();
  const existingIds = new Set<number>(tasks.map((t) => t.id));

  for (const t of tasks) {
    if (t.parent_task_id !== null && existingIds.has(t.parent_task_id)) {
      parentIdsWithChildren.add(t.parent_task_id);
    }
  }

  return tasks.filter((t) => !parentIdsWithChildren.has(t.id));
}

/**
 * Computes weighted completion progress across leaf tasks in a project (or set of projects).
 */
export function computeProjectProgress(tasks: readonly Task[]): ProjectProgress {
  const leaves = getLeafTasks(tasks);
  if (leaves.length === 0) {
    return {
      completedWeight: 0,
      totalWeight: 0,
      percent: 0,
      completedItems: 0,
      totalItems: 0,
    };
  }

  let totalWeight = 0;
  let completedWeight = 0;
  let completedItems = 0;

  for (const leaf of leaves) {
    const w = safeWeight(leaf.weight);
    totalWeight += w;
    if (leaf.is_done === 1) {
      completedWeight += w;
      completedItems += 1;
    }
  }

  const percent = totalWeight > 0 ? Math.round((completedWeight / totalWeight) * 100) : 0;

  return {
    completedWeight,
    totalWeight,
    percent,
    completedItems,
    totalItems: leaves.length,
  };
}

/**
 * Computes human-readable countdown status for a YYYY-MM-DD deadline relative to `now`.
 */
export function computeDeadlineStatus(deadline: string | null, now: Date): DeadlineStatus {
  const target = parseLocalDateOnly(deadline);
  if (!target) {
    return { kind: 'none', daysRemaining: null, label: 'No deadline' };
  }

  const today = startOfLocalDay(now);
  const diffDays = Math.round((target.getTime() - today.getTime()) / MS_PER_DAY);

  if (diffDays < 0) {
    return {
      kind: 'overdue',
      daysRemaining: diffDays,
      label: `Overdue ${Math.abs(diffDays)}d`,
    };
  }
  if (diffDays === 0) {
    return { kind: 'today', daysRemaining: 0, label: 'Due today' };
  }
  if (diffDays <= 3) {
    return { kind: 'soon', daysRemaining: diffDays, label: `${diffDays}d left` };
  }
  return { kind: 'upcoming', daysRemaining: diffDays, label: `${diffDays}d left` };
}

/**
 * Builds a daily completion trend over the last `days` local calendar days (default 14).
 * Uses leaf tasks only so parent auto-completion does not double-count subtask completions.
 */
export function computeCompletionTrend(
  tasks: readonly Task[],
  now: Date,
  days = 14
): TrendPoint[] {
  const today = startOfLocalDay(now);
  const points: TrendPoint[] = [];
  const byDate = new Map<string, TrendPoint>();

  for (let offset = days - 1; offset >= 0; offset--) {
    const dayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const dateStr = toLocalDateString(dayDate);
    const point: TrendPoint = {
      dateStr,
      shortLabel: `${pad2(dayDate.getMonth() + 1)}/${pad2(dayDate.getDate())}`,
      count: 0,
      weightedCount: 0,
    };
    points.push(point);
    byDate.set(dateStr, point);
  }

  const leaves = getLeafTasks(tasks);
  for (const task of leaves) {
    if (task.is_done !== 1 || !task.completed_at) continue;
    const completedDay = parseLocalDateOnly(task.completed_at);
    if (!completedDay) continue;
    const bucket = byDate.get(toLocalDateString(completedDay));
    if (!bucket) continue;
    bucket.count += 1;
    bucket.weightedCount += safeWeight(task.weight);
  }

  return points;
}

/**
 * Returns incomplete tasks that have a due_date, sorted from most overdue / soonest to latest.
 */
export function getUpcomingDueTasks(
  tasks: readonly Task[],
  projects: readonly Project[],
  now: Date,
  limit = 6
): UpcomingDueTask[] {
  const projectMap = new Map<number, Project>();
  for (const p of projects) {
    projectMap.set(p.id, p);
  }

  const items: UpcomingDueTask[] = [];
  for (const task of tasks) {
    if (task.is_done === 1 || !task.due_date) continue;
    const deadline = computeDeadlineStatus(task.due_date, now);
    if (deadline.kind === 'none') continue;
    const project = task.project_id !== null ? projectMap.get(task.project_id) : undefined;
    items.push({
      task,
      projectTitle: project ? project.title : null,
      projectColor: project ? project.color : '#64748b',
      deadline,
    });
  }

  items.sort((a, b) => {
    const aDays = a.deadline.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    const bDays = b.deadline.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    if (aDays !== bDays) return aDays - bDays;
    return a.task.id - b.task.id;
  });

  return items.slice(0, limit);
}
