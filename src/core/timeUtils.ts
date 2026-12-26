export const WEEKDAY_COLUMNS = [1, 2, 3, 4, 5, 6, 0] as const;

export const DAY_NAMES_SHORT = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

export const DAY_NAMES_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function parseTimeHHMM(hhmm: string): { hours: number; minutes: number } | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return { hours, minutes };
}

export function timeToMinutes(hhmm: string): number {
  const parsed = parseTimeHHMM(hhmm);
  if (!parsed) return 0;
  return parsed.hours * 60 + parsed.minutes;
}

export function formatTimeHHMM(hours: number, minutes: number): string {
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/**
 * Formats a Date into local ISO 8601 without timezone suffix ("YYYY-MM-DDTHH:MM:SS").
 * Keeping local wall-clock ISO ensures SQLite lexicographical day range queries align
 * with the user's local calendar day.
 */
export function toLocalIsoString(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function buildDateWithHHMM(baseDate: Date, hhmm: string): Date | null {
  const parsed = parseTimeHHMM(hhmm);
  if (!parsed) return null;
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    parsed.hours,
    parsed.minutes,
    0,
    0
  );
}

export function getLocalDayBounds(date: Date): { startIso: string; endIso: string } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const nextDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0);
  return {
    startIso: toLocalIsoString(start),
    endIso: toLocalIsoString(nextDay),
  };
}

export function formatIsoTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--:--';
  return formatTimeHHMM(parsed.getHours(), parsed.getMinutes());
}

export function formatTimestampShort(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const month = pad2(parsed.getMonth() + 1);
  const day = pad2(parsed.getDate());
  return `${month}/${day} ${formatTimeHHMM(parsed.getHours(), parsed.getMinutes())}`;
}
