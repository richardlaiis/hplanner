import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterNotes,
  getNoteDateStr,
  isSameLocalDate,
  shiftLocalDate,
} from '../noteFilter.ts';
import type { Note } from '../types.ts';

const sampleNotes: Note[] = [
  {
    id: 1,
    content: 'Algorithms lecture notes',
    created_at: '2026-12-26T09:15:00',
    updated_at: '2026-12-26T09:30:00',
    linked_event_id: null,
    linked_template_id: 1,
  },
  {
    id: 2,
    content: 'Random thought today',
    created_at: '2026-12-26T14:00:00',
    updated_at: '2026-12-26T14:00:00',
    linked_event_id: null,
    linked_template_id: null,
  },
  {
    id: 3,
    content: 'Yesterday advisor sync',
    created_at: '2026-12-25T11:00:00',
    updated_at: '2026-12-25T11:20:00',
    linked_event_id: 10,
    linked_template_id: null,
  },
  {
    id: 4,
    content: 'Yesterday algorithms prep',
    created_at: '2026-12-25T16:00:00',
    updated_at: '2026-12-25T16:00:00',
    linked_event_id: null,
    linked_template_id: 1,
  },
];

describe('noteFilter', () => {
  it('extracts YYYY-MM-DD local date from created_at', () => {
    assert.equal(getNoteDateStr(sampleNotes[0]), '2026-12-26');
    assert.equal(getNoteDateStr(sampleNotes[2]), '2026-12-25');
  });

  it('filters notes by specific date only', () => {
    const dec25 = filterNotes(sampleNotes, 'all', '2026-12-25');
    assert.deepEqual(
      dec25.map((n) => n.id),
      [3, 4]
    );
  });

  it('combines date filter and context filter (course / inbox / event)', () => {
    const dec25Algo = filterNotes(sampleNotes, 'template:1', '2026-12-25');
    assert.deepEqual(
      dec25Algo.map((n) => n.id),
      [4]
    );

    const dec26Inbox = filterNotes(sampleNotes, 'inbox', '2026-12-26');
    assert.deepEqual(
      dec26Inbox.map((n) => n.id),
      [2]
    );

    const eventNotes = filterNotes(sampleNotes, 'event:10', '2026-12-25');
    assert.deepEqual(
      eventNotes.map((n) => n.id),
      [3]
    );
  });

  it('returns all context-matched notes when date filter is null', () => {
    const allAlgo = filterNotes(sampleNotes, 'template:1', null);
    assert.deepEqual(
      allAlgo.map((n) => n.id),
      [1, 4]
    );
  });

  it('shifts and compares local dates cleanly across month/year boundaries', () => {
    const dec31 = new Date(2026, 11, 31, 12, 0, 0);
    const jan1 = shiftLocalDate(dec31, 1);
    assert.equal(jan1.getFullYear(), 2027);
    assert.equal(jan1.getMonth(), 0);
    assert.equal(jan1.getDate(), 1);
    assert.equal(isSameLocalDate(jan1, new Date(2027, 0, 1, 23, 59, 0)), true);
    assert.equal(isSameLocalDate(jan1, dec31), false);
  });

  it('filters notes by case-insensitive keyword query across content and resolved labels', () => {
    const byContent = filterNotes(sampleNotes, 'all', null, 'ADVISOR');
    assert.deepEqual(
      byContent.map((n) => n.id),
      [3]
    );

    const byLabel = filterNotes(sampleNotes, 'all', null, 'algorithms', (n) =>
      n.linked_template_id === 1 ? 'Algorithms' : ''
    );
    assert.deepEqual(
      byLabel.map((n) => n.id),
      [1, 4]
    );

    const combined = filterNotes(sampleNotes, 'template:1', '2026-12-25', 'prep');
    assert.deepEqual(
      combined.map((n) => n.id),
      [4]
    );
  });
});
