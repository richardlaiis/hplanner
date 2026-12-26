import type { Note } from './types.ts';
import { toLocalDateString } from './timeUtils.ts';

export type NoteContextFilter =
  | 'all'
  | 'inbox'
  | `template:${number}`
  | `event:${number}`;

/**
 * Extracts the local YYYY-MM-DD calendar date from a note's `created_at` timestamp.
 */
export function getNoteDateStr(note: Pick<Note, 'created_at'>): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(note.created_at.trim());
  if (match) return match[1];
  const parsed = new Date(note.created_at);
  if (Number.isNaN(parsed.getTime())) return '';
  return toLocalDateString(parsed);
}

export function isSameLocalDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function shiftLocalDate(date: Date, deltaDays: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays, 12, 0, 0, 0);
}

/**
 * Filters notes by an optional YYYY-MM-DD date filter and a context filter (all/inbox/template/event).
 */
export function filterNotes(
  notes: readonly Note[],
  contextFilter: NoteContextFilter,
  dateFilter: string | null
): Note[] {
  const normalizedDate = dateFilter && dateFilter.trim() ? dateFilter.trim() : null;

  return notes.filter((note) => {
    if (normalizedDate && getNoteDateStr(note) !== normalizedDate) {
      return false;
    }

    if (contextFilter === 'all') return true;
    if (contextFilter === 'inbox') {
      return note.linked_event_id === null && note.linked_template_id === null;
    }
    if (contextFilter.startsWith('template:')) {
      const id = Number(contextFilter.slice('template:'.length));
      return note.linked_template_id === id;
    }
    if (contextFilter.startsWith('event:')) {
      const id = Number(contextFilter.slice('event:'.length));
      return note.linked_event_id === id;
    }
    return true;
  });
}
