import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseAndValidateBackup } from '../backupValidator.ts';

describe('parseAndValidateBackup', () => {
  it('validates a complete backup, orders parent tasks before subtasks, and cleans dangling FKs', () => {
    const raw = JSON.stringify({
      schema_version: 2,
      exported_at: '2026-12-26T17:00:00',
      data: {
        schedule_templates: [
          {
            id: 1,
            title: 'Algorithms',
            day_of_week: 1,
            start_time: '09:00',
            end_time: '10:30',
            color: '#2563eb',
            category: 'CS',
          },
        ],
        schedule_events: [
          {
            id: 10,
            template_id: 999, // dangling -> should become null
            title: 'One-off',
            start_at: '2026-12-26T14:00:00',
            end_at: '2026-12-26T15:00:00',
          },
        ],
        projects: [{ id: 5, title: 'OS Project', deadline: '2027-01-10', color: '#0d9488' }],
        tasks: [
          // Subtask appears before parent in JSON -> validator must reorder parent first
          {
            id: 21,
            project_id: 5,
            parent_task_id: 20,
            title: 'Subtask A',
            is_done: 0,
            due_date: null,
            weight: 1,
            completed_at: null,
          },
          {
            id: 20,
            project_id: 5,
            title: 'Parent Task', // missing parent_task_id (Phase 1 format) -> null
            is_done: 0,
            due_date: '2027-01-05',
            weight: 2,
            completed_at: null,
          },
        ],
        notes: [
          {
            id: 100,
            content: 'Valid linked note',
            created_at: '2026-12-26T09:10:00',
            updated_at: '2026-12-26T09:10:00',
            linked_event_id: 10,
            linked_template_id: 1,
          },
          {
            id: 101,
            content: 'Dangling link note',
            created_at: '2026-12-26T10:10:00',
            updated_at: '2026-12-26T10:10:00',
            linked_event_id: 888, // dangling -> null
            linked_template_id: 777, // dangling -> null
          },
        ],
      },
    });

    const validated = parseAndValidateBackup(raw);
    assert.equal(validated.data.schedule_events[0].template_id, null);
    assert.deepEqual(
      validated.data.tasks.map((t) => t.id),
      [20, 21]
    );
    assert.equal(validated.data.tasks[0].parent_task_id, null);
    assert.equal(validated.data.tasks[1].parent_task_id, 20);
    assert.equal(validated.data.notes[0].linked_event_id, 10);
    assert.equal(validated.data.notes[1].linked_event_id, null);
    assert.equal(validated.data.notes[1].linked_template_id, null);
  });

  it('rejects malformed JSON and missing required tables', () => {
    assert.throws(() => parseAndValidateBackup('{not json'), /Invalid JSON/);
    assert.throws(() => parseAndValidateBackup('{}'), /top-level "data"/);
    assert.throws(
      () => parseAndValidateBackup(JSON.stringify({ data: { notes: [] } })),
      /schedule_templates/
    );
  });
});
