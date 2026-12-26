import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectTaskTree,
  computeCompletionTrend,
  computeDeadlineStatus,
  computeProjectProgress,
  getUpcomingDueTasks,
} from '../projectAnalytics.ts';
import type { Project, Task } from '../types.ts';

function makeTask(overrides: Partial<Task> & { id: number; title: string }): Task {
  return {
    project_id: 1,
    parent_task_id: null,
    is_done: 0,
    due_date: null,
    weight: 1,
    completed_at: null,
    ...overrides,
  };
}

describe('projectAnalytics', () => {
  it('builds a 2-level task tree sorting incomplete items before completed items', () => {
    const tasks: Task[] = [
      makeTask({ id: 1, title: 'Finished parent', is_done: 1 }),
      makeTask({ id: 2, title: 'Active parent', is_done: 0 }),
      makeTask({ id: 3, parent_task_id: 2, title: 'Done subtask', is_done: 1 }),
      makeTask({ id: 4, parent_task_id: 2, title: 'Open subtask', is_done: 0 }),
    ];

    const tree = buildProjectTaskTree(tasks);
    assert.equal(tree.length, 2);
    assert.equal(tree[0].task.id, 2);
    assert.deepEqual(
      tree[0].subtasks.map((s) => s.id),
      [4, 3]
    );
    assert.equal(tree[1].task.id, 1);
    assert.equal(tree[1].subtasks.length, 0);
  });

  it('computes weighted progress using leaf tasks without double-counting parent tasks', () => {
    const tasks: Task[] = [
      // Parent 1 has 2 subtasks (equal weight 1 each): 1 done, 1 open
      makeTask({ id: 1, title: 'Parent A', weight: 10, is_done: 0 }),
      makeTask({ id: 2, parent_task_id: 1, title: 'Sub A1', weight: 1, is_done: 1 }),
      makeTask({ id: 3, parent_task_id: 1, title: 'Sub A2', weight: 1, is_done: 0 }),
      // Standalone top-level task with weight 2, done
      makeTask({ id: 4, title: 'Task B', weight: 2, is_done: 1 }),
    ];

    // Leaves are Sub A1 (w=1, done), Sub A2 (w=1, open), Task B (w=2, done) => 3 / 4 = 75%
    const progress = computeProjectProgress(tasks);
    assert.equal(progress.completedWeight, 3);
    assert.equal(progress.totalWeight, 4);
    assert.equal(progress.percent, 75);
    assert.equal(progress.completedItems, 2);
    assert.equal(progress.totalItems, 3);
  });

  it('computes deadline countdown statuses accurately', () => {
    const now = new Date(2026, 11, 26, 15, 0, 0);

    assert.deepEqual(computeDeadlineStatus(null, now), {
      kind: 'none',
      daysRemaining: null,
      label: 'No deadline',
    });
    assert.deepEqual(computeDeadlineStatus('2026-12-24', now), {
      kind: 'overdue',
      daysRemaining: -2,
      label: 'Overdue 2d',
    });
    assert.deepEqual(computeDeadlineStatus('2026-12-26', now), {
      kind: 'today',
      daysRemaining: 0,
      label: 'Due today',
    });
    assert.deepEqual(computeDeadlineStatus('2026-12-29', now), {
      kind: 'soon',
      daysRemaining: 3,
      label: '3d left',
    });
    assert.deepEqual(computeDeadlineStatus('2027-01-05', now), {
      kind: 'upcoming',
      daysRemaining: 10,
      label: '10d left',
    });
  });

  it('computes a 14-day completion trend using leaf tasks only', () => {
    const now = new Date(2026, 11, 26, 15, 0, 0);
    const tasks: Task[] = [
      // Parent auto-completed along with its single subtask -> should count as 1, not 2
      makeTask({ id: 1, title: 'Parent', is_done: 1, completed_at: '2026-12-26T10:00:00' }),
      makeTask({
        id: 2,
        parent_task_id: 1,
        title: 'Child',
        is_done: 1,
        completed_at: '2026-12-26T10:00:00',
      }),
      // Leaf completed 3 days ago
      makeTask({
        id: 3,
        title: 'Earlier task',
        weight: 2,
        is_done: 1,
        completed_at: '2026-12-23T18:30:00',
      }),
      // Outside 14-day window (15 days ago) -> ignored
      makeTask({
        id: 4,
        title: 'Old task',
        is_done: 1,
        completed_at: '2026-12-10T09:00:00',
      }),
    ];

    const trend = computeCompletionTrend(tasks, now, 14);
    assert.equal(trend.length, 14);
    assert.equal(trend[0].dateStr, '2026-12-13');
    assert.equal(trend[13].dateStr, '2026-12-26');
    assert.equal(trend[13].count, 1);

    const dec23 = trend.find((p) => p.dateStr === '2026-12-23');
    assert.equal(dec23?.count, 1);
    assert.equal(dec23?.weightedCount, 2);
  });

  it('returns upcoming incomplete due tasks ordered by soonest deadline first', () => {
    const now = new Date(2026, 11, 26, 15, 0, 0);
    const projects: Project[] = [
      { id: 1, title: 'OS Lab', deadline: '2026-12-30', color: '#2563eb' },
    ];
    const tasks: Task[] = [
      makeTask({ id: 1, title: 'Done due task', due_date: '2026-12-25', is_done: 1 }),
      makeTask({ id: 2, title: 'Later task', due_date: '2026-12-30', is_done: 0 }),
      makeTask({ id: 3, title: 'Overdue task', due_date: '2026-12-24', is_done: 0 }),
      makeTask({ id: 4, title: 'No due date', due_date: null, is_done: 0 }),
    ];

    const upcoming = getUpcomingDueTasks(tasks, projects, now);
    assert.deepEqual(
      upcoming.map((u) => u.task.id),
      [3, 2]
    );
    assert.equal(upcoming[0].projectTitle, 'OS Lab');
    assert.equal(upcoming[0].deadline.kind, 'overdue');
  });
});
