import type {
  ContextMatch,
  ContextPhase,
  ResolveContextOptions,
  ScheduleEvent,
  ScheduleTemplate,
} from './types.ts';
import { buildDateWithHHMM } from './timeUtils.ts';

export const DEFAULT_PRE_BUFFER_MINUTES = 10;
export const DEFAULT_POST_BUFFER_MINUTES = 15;

const MS_PER_MINUTE = 60_000;

interface RankedCandidate<T> {
  item: T;
  id: number;
  phase: ContextPhase;
  distanceMs: number;
  startMs: number;
}

function evaluateInterval(
  nowMs: number,
  startMs: number,
  endMs: number,
  preBufferMs: number,
  postBufferMs: number
): { phase: ContextPhase; distanceMs: number } | null {
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return null;
  }

  if (nowMs >= startMs && nowMs <= endMs) {
    return { phase: 'active', distanceMs: 0 };
  }

  if (nowMs >= startMs - preBufferMs && nowMs < startMs) {
    return { phase: 'before_buffer', distanceMs: startMs - nowMs };
  }

  if (nowMs > endMs && nowMs <= endMs + postBufferMs) {
    return { phase: 'after_buffer', distanceMs: nowMs - endMs };
  }

  return null;
}

function compareCandidates<T>(a: RankedCandidate<T>, b: RankedCandidate<T>): number {
  const aActive = a.phase === 'active' ? 0 : 1;
  const bActive = b.phase === 'active' ? 0 : 1;
  if (aActive !== bActive) {
    return aActive - bActive;
  }

  if (a.distanceMs !== b.distanceMs) {
    return a.distanceMs - b.distanceMs;
  }

  if (a.phase === 'active' && b.phase === 'active') {
    if (a.startMs !== b.startMs) {
      return b.startMs - a.startMs;
    }
    return a.id - b.id;
  }

  // On exact buffer distance tie, prefer upcoming item (before_buffer) over just-ended item.
  const aBefore = a.phase === 'before_buffer' ? 0 : 1;
  const bBefore = b.phase === 'before_buffer' ? 0 : 1;
  if (aBefore !== bBefore) {
    return aBefore - bBefore;
  }

  return a.id - b.id;
}

/**
 * Checks whether a time slot is strictly running at `now` (inclusive, without buffers).
 * Used for highlighting currently active slots on the Today timeline.
 */
export function isSlotActive(start: Date, end: Date, now: Date): boolean {
  const nowMs = now.getTime();
  return nowMs >= start.getTime() && nowMs <= end.getTime();
}

/**
 * Pure time-matching function that resolves which schedule context `now` belongs to.
 *
 * Rules:
 * 1. Matches intervals within [start - preBufferMinutes, end + postBufferMinutes].
 * 2. One-off events (`schedule_events`) strictly take precedence over recurring templates.
 * 3. Within the same tier, strictly active items beat buffered items, and closer buffers win.
 * 4. If nothing matches, returns an Inbox match.
 */
export function resolveCurrentContext(
  now: Date,
  events: readonly ScheduleEvent[],
  templates: readonly ScheduleTemplate[],
  options: ResolveContextOptions = {}
): ContextMatch {
  const preBufferMs = (options.preBufferMinutes ?? DEFAULT_PRE_BUFFER_MINUTES) * MS_PER_MINUTE;
  const postBufferMs = (options.postBufferMinutes ?? DEFAULT_POST_BUFFER_MINUTES) * MS_PER_MINUTE;
  const nowMs = now.getTime();

  // Tier 1: One-off schedule events
  const matchingEvents: RankedCandidate<ScheduleEvent>[] = [];
  for (const event of events) {
    const startMs = new Date(event.start_at).getTime();
    const endMs = new Date(event.end_at).getTime();
    const evaluation = evaluateInterval(nowMs, startMs, endMs, preBufferMs, postBufferMs);
    if (evaluation) {
      matchingEvents.push({
        item: event,
        id: event.id,
        phase: evaluation.phase,
        distanceMs: evaluation.distanceMs,
        startMs,
      });
    }
  }

  if (matchingEvents.length > 0) {
    matchingEvents.sort(compareCandidates);
    const winner = matchingEvents[0];
    return {
      kind: 'event',
      phase: winner.phase,
      event: winner.item,
      template: null,
      linkedEventId: winner.item.id,
      linkedTemplateId: winner.item.template_id,
      label: winner.item.title,
    };
  }

  // Tier 2: Recurring schedule templates (evaluate yesterday, today, and tomorrow for midnight buffers)
  const candidateDays = [-1, 0, 1].map(
    (offset) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
  );

  const matchingTemplates: RankedCandidate<ScheduleTemplate>[] = [];
  for (const dayDate of candidateDays) {
    const dayOfWeek = dayDate.getDay();
    for (const template of templates) {
      if (template.day_of_week !== dayOfWeek) continue;

      const startDate = buildDateWithHHMM(dayDate, template.start_time);
      const endDate = buildDateWithHHMM(dayDate, template.end_time);
      if (!startDate || !endDate) continue;

      const startMs = startDate.getTime();
      const endMs = endDate.getTime();
      const evaluation = evaluateInterval(nowMs, startMs, endMs, preBufferMs, postBufferMs);
      if (evaluation) {
        matchingTemplates.push({
          item: template,
          id: template.id,
          phase: evaluation.phase,
          distanceMs: evaluation.distanceMs,
          startMs,
        });
      }
    }
  }

  if (matchingTemplates.length > 0) {
    matchingTemplates.sort(compareCandidates);
    const winner = matchingTemplates[0];
    return {
      kind: 'template',
      phase: winner.phase,
      event: null,
      template: winner.item,
      linkedEventId: null,
      linkedTemplateId: winner.item.id,
      label: winner.item.title,
    };
  }

  return {
    kind: 'inbox',
    phase: null,
    event: null,
    template: null,
    linkedEventId: null,
    linkedTemplateId: null,
    label: null,
  };
}
