import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isSlotActive, resolveCurrentContext } from '../contextResolver.ts';
import type { ScheduleEvent, ScheduleTemplate } from '../types.ts';

// 2026-12-28 is a Monday (day_of_week = 1)
function mondayAt(hours: number, minutes: number): Date {
  return new Date(2026, 11, 28, hours, minutes, 0, 0);
}

const sampleTemplates: ScheduleTemplate[] = [
  {
    id: 1,
    title: 'Algorithms',
    day_of_week: 1,
    start_time: '09:00',
    end_time: '10:30',
    color: '#2563eb',
    category: 'CS',
  },
  {
    id: 2,
    title: 'Operating Systems',
    day_of_week: 1,
    start_time: '10:40',
    end_time: '12:00',
    color: '#0d9488',
    category: 'CS',
  },
  {
    id: 3,
    title: 'Tuesday Seminar',
    day_of_week: 2,
    start_time: '09:00',
    end_time: '10:00',
    color: '#7c3aed',
    category: 'Seminar',
  },
];

describe('resolveCurrentContext', () => {
  it('matches an active recurring template during class hours', () => {
    const result = resolveCurrentContext(mondayAt(9, 45), [], sampleTemplates);

    assert.equal(result.kind, 'template');
    assert.equal(result.phase, 'active');
    assert.equal(result.linkedTemplateId, 1);
    assert.equal(result.linkedEventId, null);
    assert.equal(result.label, 'Algorithms');
  });

  it('matches within the 10-minute pre-class buffer (inclusive boundary)', () => {
    const exactBoundary = resolveCurrentContext(mondayAt(8, 50), [], sampleTemplates);
    assert.equal(exactBoundary.kind, 'template');
    assert.equal(exactBoundary.phase, 'before_buffer');
    assert.equal(exactBoundary.linkedTemplateId, 1);
    assert.equal(exactBoundary.label, 'Algorithms');

    const fiveMinBefore = resolveCurrentContext(mondayAt(8, 55), [], sampleTemplates);
    assert.equal(fiveMinBefore.kind, 'template');
    assert.equal(fiveMinBefore.phase, 'before_buffer');
    assert.equal(fiveMinBefore.linkedTemplateId, 1);
  });

  it('matches within the 15-minute post-class buffer (inclusive boundary)', () => {
    const tenMinAfter = resolveCurrentContext(mondayAt(12, 10), [], sampleTemplates);
    assert.equal(tenMinAfter.kind, 'template');
    assert.equal(tenMinAfter.phase, 'after_buffer');
    assert.equal(tenMinAfter.linkedTemplateId, 2);
    assert.equal(tenMinAfter.label, 'Operating Systems');

    const exactBoundary = resolveCurrentContext(mondayAt(12, 15), [], sampleTemplates);
    assert.equal(exactBoundary.kind, 'template');
    assert.equal(exactBoundary.phase, 'after_buffer');
    assert.equal(exactBoundary.linkedTemplateId, 2);
  });

  it('falls back to Inbox when outside all schedule windows and buffers', () => {
    const beforePreBuffer = resolveCurrentContext(mondayAt(8, 49), [], sampleTemplates);
    assert.equal(beforePreBuffer.kind, 'inbox');
    assert.equal(beforePreBuffer.phase, null);
    assert.equal(beforePreBuffer.linkedEventId, null);
    assert.equal(beforePreBuffer.linkedTemplateId, null);
    assert.equal(beforePreBuffer.label, null);

    const afterPostBuffer = resolveCurrentContext(mondayAt(12, 16), [], sampleTemplates);
    assert.equal(afterPostBuffer.kind, 'inbox');
    assert.equal(afterPostBuffer.label, null);
  });

  it('prioritizes a one-off schedule event over a recurring template', () => {
    const events: ScheduleEvent[] = [
      {
        id: 10,
        template_id: null,
        title: 'Advisor 1-on-1',
        start_at: '2026-12-28T09:15:00',
        end_at: '2026-12-28T10:00:00',
      },
    ];

    const result = resolveCurrentContext(mondayAt(9, 30), events, sampleTemplates);

    assert.equal(result.kind, 'event');
    assert.equal(result.phase, 'active');
    assert.equal(result.linkedEventId, 10);
    assert.equal(result.linkedTemplateId, null);
    assert.equal(result.label, 'Advisor 1-on-1');
  });

  it('prefers an active class over a previous class still in its post-buffer', () => {
    // At 10:42, Algorithms (09:00-10:30) is in post-buffer (+12m), while OS (10:40-12:00) is active.
    const result = resolveCurrentContext(mondayAt(10, 42), [], sampleTemplates);

    assert.equal(result.kind, 'template');
    assert.equal(result.phase, 'active');
    assert.equal(result.linkedTemplateId, 2);
    assert.equal(result.label, 'Operating Systems');
  });

  it('preserves template_id when a matched one-off event originates from a template', () => {
    const events: ScheduleEvent[] = [
      {
        id: 22,
        template_id: 1,
        title: 'Algorithms Midterm Review',
        start_at: '2026-12-28T14:00:00',
        end_at: '2026-12-28T15:00:00',
      },
    ];

    const result = resolveCurrentContext(mondayAt(13, 52), events, sampleTemplates);

    assert.equal(result.kind, 'event');
    assert.equal(result.phase, 'before_buffer');
    assert.equal(result.linkedEventId, 22);
    assert.equal(result.linkedTemplateId, 1);
    assert.equal(result.label, 'Algorithms Midterm Review');
  });

  it('isSlotActive checks strict [start, end] interval without buffers', () => {
    const start = mondayAt(9, 0);
    const end = mondayAt(10, 30);

    assert.equal(isSlotActive(start, end, mondayAt(8, 55)), false);
    assert.equal(isSlotActive(start, end, mondayAt(9, 0)), true);
    assert.equal(isSlotActive(start, end, mondayAt(10, 30)), true);
    assert.equal(isSlotActive(start, end, mondayAt(10, 31)), false);
  });
});
