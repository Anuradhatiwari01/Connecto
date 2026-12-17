'use client';

import Link from 'next/link';
import { useEffect, useRef, type KeyboardEvent } from 'react';

import { formatClockTime, type Meeting } from '@/features/meetings';
import {
  addDays,
  formatDay,
  formatWeekday,
  parseKey,
  startOfWeek,
  step,
  type CalendarView,
  type DayKey,
} from './calendar';

/** In a month cell, this many consultations show; the rest are behind "more". */
const MONTH_CELL_LIMIT = 3;

const countLabel = (count: number) =>
  count === 0 ? '' : `, ${count} ${count === 1 ? 'consultation' : 'consultations'}`;

/** Where an arrow key goes from a day, or null for a key the grid does not use. */
function targetOf(view: CalendarView, anchor: DayKey, key: string): DayKey | null {
  const down = view === 'month' ? 7 : 1;
  switch (key) {
    case 'ArrowLeft':
      return addDays(anchor, -1);
    case 'ArrowRight':
      return addDays(anchor, 1);
    case 'ArrowUp':
      return addDays(anchor, -down);
    case 'ArrowDown':
      return addDays(anchor, down);
    case 'Home':
      return startOfWeek(anchor);
    case 'End':
      return addDays(startOfWeek(anchor), 6);
    case 'PageUp':
      return step(view, anchor, -1);
    case 'PageDown':
      return step(view, anchor, 1);
    default:
      return null;
  }
}

function MeetingChip({ meeting, timeZone }: { meeting: Meeting; timeZone: string }) {
  const live = meeting.status === 'live';
  const time = meeting.scheduledAt ? formatClockTime(meeting.scheduledAt, timeZone) : 'Instant';
  return (
    <Link
      href={`/history/${meeting.id}`}
      className={`flex min-h-8 items-center gap-1 rounded-input px-2 py-1 text-left text-sm leading-5 hover:brightness-95 ${
        live ? 'bg-purple-600 text-white' : 'bg-purple-100 text-purple-800'
      }`}
    >
      <span className="shrink-0 font-semibold">{live ? 'Live' : time}</span>
      <span className="truncate">{meeting.title}</span>
    </Link>
  );
}

/**
 * The days of a month or a week as an ARIA grid. One day is in the tab order (the anchor); arrow
 * keys, Home, End, Page Up and Page Down move between days and change the period when they run off
 * its edge. Each day is a button, and its consultations are links inside it.
 */
export function CalendarGrid({
  view,
  anchor,
  days,
  today,
  byDay,
  timeZone,
  labelledBy,
  onAnchor,
  onDay,
  onShowWeek,
}: {
  view: CalendarView;
  anchor: DayKey;
  days: readonly DayKey[];
  today: DayKey;
  byDay: ReadonlyMap<DayKey, Meeting[]>;
  timeZone: string;
  labelledBy: string;
  onAnchor: (day: DayKey) => void;
  /** A day was chosen with click, Enter or Space. */
  onDay: (day: DayKey, opener: HTMLElement) => void;
  onShowWeek: (day: DayKey) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);

  // The target day may only exist after the period changes, so focus it once it has rendered.
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${anchor}"]`)?.focus();
  }, [anchor, days]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, day: DayKey) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = targetOf(view, day, event.key);
    if (!target) return;
    event.preventDefault();
    refocus.current = true;
    onAnchor(target);
  };

  const anchorMonth = parseKey(anchor).month;
  const weeks: DayKey[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const rowCols = view === 'week' ? 'grid-cols-1 sm:grid-cols-7' : 'grid-cols-7';
  const cellHeight = view === 'week' ? 'min-h-24 sm:min-h-64' : 'min-h-16 md:min-h-32';

  return (
    <div ref={grid} role="grid" aria-labelledby={labelledBy} className="space-y-1">
      <div
        role="row"
        className={`${view === 'week' ? 'hidden sm:grid' : 'grid'} grid-cols-7 gap-1`}
      >
        {weeks[0]?.map((day) => (
          <div
            key={day}
            role="columnheader"
            aria-label={formatWeekday(day, 'long')}
            className="px-1 py-1 text-center text-sm font-semibold text-purple-800"
          >
            <span aria-hidden="true">{formatWeekday(day, 'short')}</span>
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} role="row" className={`grid ${rowCols} gap-1`}>
          {week.map((day) => {
            const meetings = byDay.get(day) ?? [];
            const isToday = day === today;
            const isAnchor = day === anchor;
            const outside = view === 'month' && parseKey(day).month !== anchorMonth;
            const shown = view === 'month' ? meetings.slice(0, MONTH_CELL_LIMIT) : meetings;
            const hidden = meetings.length - shown.length;
            return (
              <div
                key={day}
                role="gridcell"
                aria-selected={isAnchor}
                className={`flex flex-col gap-1 rounded-tile border border-white/60 p-1 ${cellHeight} ${
                  isAnchor ? 'bg-white/70' : outside ? 'bg-white/20' : 'bg-white/40'
                }`}
              >
                <button
                  type="button"
                  data-day={day}
                  tabIndex={isAnchor ? 0 : -1}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${formatDay(day)}${countLabel(meetings.length)}${isToday ? ', today' : ''}`}
                  onClick={(event) => onDay(day, event.currentTarget)}
                  onKeyDown={(event) => onKeyDown(event, day)}
                  className={`flex min-h-9 items-center gap-1 self-start rounded-pill px-2 text-base font-semibold ${
                    isToday
                      ? 'bg-purple-600 text-white'
                      : outside
                        ? 'text-ink-muted hover:bg-purple-100'
                        : 'text-purple-800 hover:bg-purple-100'
                  }`}
                >
                  {view === 'week' && (
                    <span aria-hidden="true" className="font-medium sm:hidden">
                      {formatWeekday(day, 'short')}
                    </span>
                  )}
                  {parseKey(day).day}
                  {view === 'month' && meetings.length > 0 && (
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full md:hidden ${isToday ? 'bg-white' : 'bg-purple-600'}`}
                    />
                  )}
                </button>
                <div
                  className={`min-w-0 flex-col gap-1 ${view === 'month' ? 'hidden md:flex' : 'flex'}`}
                >
                  {shown.map((meeting) => (
                    <MeetingChip key={meeting.id} meeting={meeting} timeZone={timeZone} />
                  ))}
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={() => onShowWeek(day)}
                      className="min-h-8 rounded-input px-2 text-left text-sm font-medium text-purple-800 underline"
                    >
                      {hidden} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
