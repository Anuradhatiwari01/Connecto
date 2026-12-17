/**
 * Calendar maths for the Schedule screen, in the person's own time zone and without a date
 * library: Intl knows the zone rules, and the grid itself is plain calendar arithmetic.
 *
 * A day is named by its key, "2027-03-01". Keys sort as text and are compared, stepped and counted
 * as civil dates (the same in every zone). Only turning a key into a moment, or a moment into a
 * key, needs the zone.
 */
export type CalendarView = 'month' | 'week';
export type DayKey = string;

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(year: number, month: number, day: number): DayKey {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Month is 1 to 12. */
export function parseKey(key: DayKey): { year: number; month: number; day: number } {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

function civil(key: DayKey): number {
  const { year, month, day } = parseKey(key);
  return Date.UTC(year, month - 1, day);
}

function fromCivil(ms: number): DayKey {
  const date = new Date(ms);
  return toKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function addDays(key: DayKey, days: number): DayKey {
  return fromCivil(civil(key) + days * DAY_MS);
}

/** The same day of a month some months away, or that month's last day if it is shorter. */
export function addMonths(key: DayKey, months: number): DayKey {
  const { year, month, day } = parseKey(key);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return toKey(target.getUTCFullYear(), target.getUTCMonth() + 1, Math.min(day, last));
}

/** 0 for Monday to 6 for Sunday. Weeks start on Monday, as in the rest of the app's en-GB dates. */
export function weekdayOf(key: DayKey): number {
  return (new Date(civil(key)).getUTCDay() + 6) % 7;
}

export function startOfWeek(key: DayKey): DayKey {
  return addDays(key, -weekdayOf(key));
}

export function startOfMonth(key: DayKey): DayKey {
  const { year, month } = parseKey(key);
  return toKey(year, month, 1);
}

function endOfMonth(key: DayKey): DayKey {
  return addDays(addMonths(startOfMonth(key), 1), -1);
}

/** The zone's calendar fields for a moment. */
function fieldsIn(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** The day a moment falls on in the zone. */
export function dayKeyOf(date: Date, timeZone: string): DayKey {
  const { year, month, day } = fieldsIn(date, timeZone);
  return toKey(year, month, day);
}

/** How far the zone's clock is ahead of UTC at a moment, in milliseconds. */
function offsetAt(ms: number, timeZone: string): number {
  const f = fieldsIn(new Date(ms), timeZone);
  const wall = Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second);
  return wall - Math.floor(ms / 1000) * 1000;
}

/**
 * The moment the zone's clock shows `hour:minute` on a day. A time that does not exist (the clocks
 * skipped it) lands just after the gap, and one that exists twice gives the first.
 */
export function zonedMoment(key: DayKey, hour: number, minute: number, timeZone: string): Date {
  const { year, month, day } = parseKey(key);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // The offset at the answer can differ from the offset at the guess across a clock change.
  const first = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(first, timeZone));
}

export function todayKey(timeZone: string, now: Date = new Date()): DayKey {
  return dayKeyOf(now, timeZone);
}

export interface CalendarRange {
  /** Every day shown, in order. A month is padded to whole weeks. */
  days: DayKey[];
  /** The first moment shown and the first moment after it, for the API. */
  from: string;
  to: string;
}

export function rangeOf(view: CalendarView, anchor: DayKey, timeZone: string): CalendarRange {
  const first = view === 'month' ? startOfWeek(startOfMonth(anchor)) : startOfWeek(anchor);
  const last = view === 'month' ? addDays(startOfWeek(endOfMonth(anchor)), 6) : addDays(first, 6);
  const days: DayKey[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return {
    days,
    from: zonedMoment(first, 0, 0, timeZone).toISOString(),
    to: zonedMoment(addDays(last, 1), 0, 0, timeZone).toISOString(),
  };
}

/** The day to show after pressing Previous or Next. */
export function step(view: CalendarView, anchor: DayKey, direction: 1 | -1): DayKey {
  return view === 'month' ? addMonths(anchor, direction) : addDays(anchor, 7 * direction);
}

const civilFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });

/** "Monday 12 April 2027". */
export function formatDay(key: DayKey): string {
  return civilFormat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(civil(key)))
    .replace(/,/g, '');
}

export function formatWeekday(key: DayKey, style: 'long' | 'short'): string {
  return civilFormat({ weekday: style }).format(new Date(civil(key)));
}

/** "April 2027" for a month, "12 to 18 April 2027" for a week. */
export function formatTitle(view: CalendarView, anchor: DayKey): string {
  if (view === 'month') {
    return civilFormat({ month: 'long', year: 'numeric' }).format(new Date(civil(anchor)));
  }
  const first = startOfWeek(anchor);
  const last = addDays(first, 6);
  const a = parseKey(first);
  const b = parseKey(last);
  const month = (key: DayKey, withYear: boolean) =>
    civilFormat({ day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(
      new Date(civil(key)),
    );
  if (a.month === b.month && a.year === b.year) {
    return `${a.day} to ${month(last, true)}`;
  }
  return `${month(first, a.year !== b.year)} to ${month(last, true)}`;
}

/** "12 April", for a day's heading inside the grid. */
export function formatDayMonth(key: DayKey): string {
  return civilFormat({ day: 'numeric', month: 'long' }).format(new Date(civil(key)));
}
