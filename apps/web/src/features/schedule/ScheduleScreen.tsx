'use client';

import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { useCurrentUser } from '@/features/auth/current-user';
import { CreateMeetingDialog, toLocalInput } from '@/features/meetings';
import { CalendarGrid } from './CalendarGrid';
import { formatTitle, rangeOf, step, todayKey, type CalendarView, type DayKey } from './calendar';
import { groupByDay, suggestedStart } from './days';
import { useMeetingsInRange } from './use-meetings-in-range';

const VIEWS: { id: CalendarView; label: string }[] = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
];

/** A phone has no room for a month of consultations, so it starts on the week. */
function initialView(): CalendarView {
  const narrow =
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches === true;
  return narrow ? 'week' : 'month';
}

const toggle = (active: boolean) =>
  `inline-flex min-h-11 items-center justify-center rounded-pill px-5 font-semibold ${
    active ? 'bg-purple-600 text-white' : 'text-purple-800 hover:bg-purple-100'
  }`;

const arrow =
  'inline-flex size-11 items-center justify-center rounded-pill border border-purple-200 bg-white text-purple-800 hover:bg-purple-100';

/** The Schedule page: the person's consultations on a month or week calendar. */
export function ScheduleScreen() {
  const user = useCurrentUser();
  const timeZone = user?.timezone ?? 'UTC';
  // The API allows only hosts and organization admins to create. Others can still look.
  const canCreate = user?.role === 'host' || user?.role === 'org_admin';
  const titleId = useId();

  const today = todayKey(timeZone);
  const [view, setView] = useState<CalendarView>(initialView);
  const [anchor, setAnchor] = useState<DayKey>(today);
  const [dialog, setDialog] = useState<{ open: boolean; scheduledAt?: string }>({ open: false });
  const [note, setNote] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const scheduleButton = useRef<HTMLButtonElement>(null);

  const range = useMemo(() => rangeOf(view, anchor, timeZone), [view, anchor, timeZone]);
  const query = useMeetingsInRange(range.from, range.to);
  const byDay = useMemo(() => groupByDay(query.data ?? [], timeZone), [query.data, timeZone]);
  const period = view === 'month' ? 'month' : 'week';
  const empty = query.isSuccess && !query.isPlaceholderData && byDay.size === 0;

  const move = (to: DayKey) => {
    setNote('');
    setAnchor(to);
  };

  const openDialog = (scheduledAt?: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog({ open: true, scheduledAt });
  };

  const chooseDay = (day: DayKey, button: HTMLElement) => {
    move(day);
    if (!canCreate) return;
    const start = suggestedStart(day, today, timeZone);
    if (!start) {
      setNote(
        day < today
          ? 'That day has passed, so nothing can be scheduled on it.'
          : 'There is no time left today. Pick another day to schedule a consultation.',
      );
      return;
    }
    opener.current = button;
    setDialog({ open: true, scheduledAt: toLocalInput(start) });
  };

  const returnFocusTo = () =>
    opener.current?.isConnected ? opener.current : scheduleButton.current;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] leading-7 font-bold text-purple-800">Schedule</h2>
        {canCreate && (
          <button
            type="button"
            ref={scheduleButton}
            onClick={() => openDialog()}
            className={primaryButton}
          >
            <CalendarPlus className="size-5" aria-hidden="true" />
            Schedule consultation
          </button>
        )}
      </div>

      <section className="glass space-y-4 rounded-card p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`Previous ${period}`}
              onClick={() => move(step(view, anchor, -1))}
              className={arrow}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Next ${period}`}
              onClick={() => move(step(view, anchor, 1))}
              className={arrow}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => move(today)} className={secondaryButton}>
              Today
            </button>
          </div>
          <h3
            id={titleId}
            aria-live="polite"
            className="order-last w-full text-center text-lg font-semibold text-purple-800 sm:order-none sm:w-auto"
          >
            {formatTitle(view, anchor)}
          </h3>
          <div
            role="group"
            aria-label="Calendar view"
            className="flex rounded-pill bg-white/60 p-1"
          >
            {VIEWS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={toggle(view === id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {query.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-input bg-white p-4 text-ink"
          >
            <p className="flex-1">We could not load your consultations.</p>
            <button type="button" onClick={() => void query.refetch()} className={secondaryButton}>
              Try again
            </button>
          </div>
        )}

        <CalendarGrid
          view={view}
          anchor={anchor}
          days={range.days}
          today={today}
          byDay={byDay}
          timeZone={timeZone}
          labelledBy={titleId}
          onAnchor={move}
          onDay={chooseDay}
          onShowWeek={(day) => {
            setView('week');
            move(day);
          }}
        />

        <p role="status" className="min-h-6 text-center text-base text-ink">
          {note ||
            (query.isPending || query.isPlaceholderData
              ? 'Loading your consultations…'
              : empty
                ? `No consultations this ${period}.${canCreate ? ' Choose a day to schedule one.' : ''}`
                : '')}
        </p>
        <p className="text-center text-sm text-ink">
          {`Times are shown in ${timeZone.replace(/_/g, ' ')}.`}
        </p>
      </section>

      {canCreate && (
        <CreateMeetingDialog
          open={dialog.open}
          onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
          initialMode="later"
          initialScheduledAt={dialog.scheduledAt}
          returnFocusTo={returnFocusTo}
        />
      )}
    </div>
  );
}
