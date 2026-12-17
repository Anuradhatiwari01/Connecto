import { CalendarClock, Hourglass, Users } from 'lucide-react';
import Link from 'next/link';

import { formatMeetingTime, type Meeting } from '@/features/meetings';
import { attendeesOf, formatDuration, outcomeLabel, whenOf } from './format';

/** One past consultation. The title is the link, stretched over the card so all of it is a target. */
export function HistoryCard({ meeting }: { meeting: Meeting }) {
  const attendees = attendeesOf(meeting);
  const duration =
    meeting.durationSeconds !== null ? formatDuration(meeting.durationSeconds) : null;

  return (
    <article className="glass relative flex flex-col gap-2 rounded-card p-5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-purple-600">
      <h3 className="min-w-0 text-lg font-semibold text-purple-800">
        <Link
          href={`/history/${meeting.id}`}
          className="block truncate outline-none after:absolute after:inset-0 after:rounded-card after:content-['']"
        >
          {meeting.title}
        </Link>
      </h3>
      <p className="flex items-center gap-2 text-base text-ink">
        <CalendarClock className="size-5 shrink-0" aria-hidden="true" />
        <span>{formatMeetingTime(whenOf(meeting))}</span>
      </p>
      {duration && (
        <p className="flex items-center gap-2 text-base text-ink">
          <Hourglass className="size-5 shrink-0" aria-hidden="true" />
          <span>
            <span className="sr-only">Duration: </span>
            {duration}
          </span>
        </p>
      )}
      {attendees && (
        <p className="flex items-center gap-2 text-base text-ink">
          <Users className="size-5 shrink-0" aria-hidden="true" />
          <span>
            <span className="sr-only">Participants: </span>
            {attendees}
          </span>
        </p>
      )}
      <p className="flex flex-wrap items-center gap-2 pt-1 text-sm font-medium">
        <span className="rounded-pill bg-purple-100 px-3 py-1 text-purple-800">
          {outcomeLabel(meeting)}
        </span>
        <span className="rounded-pill bg-purple-100 px-3 py-1 text-purple-800">
          {meeting.isHost ? 'You hosted' : 'You were invited'}
        </span>
      </p>
    </article>
  );
}
