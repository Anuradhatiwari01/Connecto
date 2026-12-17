import { CalendarClock, Radio, Video } from 'lucide-react';
import Link from 'next/link';

import { primaryButton } from '@/components/ui/button-styles';
import { CopyLinkButton } from './CopyLinkButton';
import { formatMeetingTime } from './format';
import { MeetingActions } from './MeetingActions';
import type { Meeting } from './types';

/** One upcoming consultation: when it is, your part in it, and the ways to share or join it. */
export function MeetingCard({ meeting }: { meeting: Meeting }) {
  const live = meeting.status === 'live';
  const when = meeting.scheduledAt
    ? formatMeetingTime(meeting.scheduledAt)
    : 'Instant consultation';

  return (
    <article className="glass flex flex-col gap-4 rounded-card p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-2">
        <h3 className="truncate text-lg font-semibold text-purple-800">{meeting.title}</h3>
        <p className="flex items-center gap-2 text-base text-ink">
          <CalendarClock className="size-5 shrink-0" aria-hidden="true" />
          <span>{when}</span>
        </p>
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {live && (
            <span className="inline-flex items-center gap-1 rounded-pill bg-purple-600 px-3 py-1 text-white">
              <Radio className="size-4" aria-hidden="true" />
              Live now
            </span>
          )}
          <span className="rounded-pill bg-purple-100 px-3 py-1 text-purple-800">
            {meeting.isHost ? 'You are hosting' : 'You are invited'}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <CopyLinkButton url={meeting.joinUrl} title={meeting.title} />
        <MeetingActions meeting={meeting} />
        <Link
          href={`/join/${meeting.joinCode}`}
          aria-label={`Join ${meeting.title}`}
          className={primaryButton}
        >
          <Video className="size-5" aria-hidden="true" />
          Join
        </Link>
      </div>
    </article>
  );
}
