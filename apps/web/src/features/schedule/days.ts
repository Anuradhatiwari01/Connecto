import type { Meeting } from '@/features/meetings';
import { dayKeyOf, zonedMoment, type DayKey } from './calendar';

const HOUR_MS = 60 * 60 * 1000;

/** When a meeting sits on the calendar: its plan, or for an instant one the moment it was made. */
export function startOf(meeting: Pick<Meeting, 'scheduledAt' | 'createdAt'>): string {
  return meeting.scheduledAt ?? meeting.createdAt;
}

/**
 * The meetings of each day, in time order. A cancelled meeting is left out: it is not going to
 * happen, and it stays findable in the history.
 */
export function groupByDay(meetings: readonly Meeting[], timeZone: string): Map<DayKey, Meeting[]> {
  const byDay = new Map<DayKey, Meeting[]>();
  for (const meeting of meetings) {
    if (meeting.status === 'cancelled') continue;
    const key = dayKeyOf(new Date(startOf(meeting)), timeZone);
    byDay.set(key, [...(byDay.get(key) ?? []), meeting]);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => Date.parse(startOf(a)) - Date.parse(startOf(b)));
  }
  return byDay;
}

/**
 * Where a new consultation on a clicked day starts: 09:00 in the person's zone, or for today the
 * next whole hour at least half an hour away. Null when there is no sensible time that day (the
 * rest of today is too short), and for a day that is over.
 */
export function suggestedStart(
  day: DayKey,
  today: DayKey,
  timeZone: string,
  now: Date = new Date(),
): Date | null {
  if (day < today) return null;
  if (day > today) return zonedMoment(day, 9, 0, timeZone);
  const next = new Date(Math.ceil((now.getTime() + HOUR_MS / 2) / HOUR_MS) * HOUR_MS);
  return dayKeyOf(next, timeZone) === day ? next : null;
}
