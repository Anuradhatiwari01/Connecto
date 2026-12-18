'use client';

import { ArrowLeft, CalendarClock, Hourglass, Video } from 'lucide-react';
import Link from 'next/link';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { SavedChat } from '@/features/chat';
import {
  formatClockTime,
  formatMeetingTime,
  MeetingActions,
  useMeetingDetails,
  type Meeting,
  type MeetingParticipant,
} from '@/features/meetings';
import { NoteEditor } from '@/features/notes';
import { ApiError } from '@/lib/api/errors';
import { displayName, formatDuration, outcomeLabel, whenOf } from './format';

// The API answers a malformed id with 400 and an unknown or not-yours one with 404. Skip the call
// for text that is not an id at all.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const backLink = `${secondaryButton} w-fit`;

function BackToHistory() {
  return (
    <Link href="/history" className={backLink}>
      <ArrowLeft className="size-5" aria-hidden="true" />
      Past consultations
    </Link>
  );
}

function presence(participant: MeetingParticipant): string {
  if (!participant.joinedAt) return 'Did not join';
  const joined = formatClockTime(participant.joinedAt);
  return participant.leftAt
    ? `Joined ${joined}, left ${formatClockTime(participant.leftAt)}`
    : `Joined ${joined}`;
}

/** The host sees everyone invited. An invitee gets only their own entry, so it is not listed. */
function People({ meeting }: { meeting: Meeting }) {
  if (!meeting.isHost || meeting.participants.length === 0) return null;
  return (
    <section aria-labelledby="people-heading" className="glass space-y-3 rounded-card p-6">
      <h3 id="people-heading" className="text-lg font-semibold text-purple-800">
        Invited
      </h3>
      <ul className="space-y-2">
        {meeting.participants.map((participant) => (
          <li key={participant.id} className="text-base text-ink">
            <span className="font-medium">{displayName(participant)}</span>
            {participant.role === 'host' ? ' (host)' : ''}
            <span className="block text-sm">{presence(participant)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading the consultation...</span>
      <div aria-hidden="true" className="glass h-32 rounded-card motion-safe:animate-pulse" />
      <div aria-hidden="true" className="glass h-64 rounded-card motion-safe:animate-pulse" />
    </div>
  );
}

function NotFound() {
  return (
    <div className="glass space-y-4 rounded-card p-6">
      <p role="alert" className="text-base text-ink">
        This consultation was not found. It may not exist, or you were not the host or an invitee.
      </p>
      <BackToHistory />
    </div>
  );
}

/** One past consultation: when it was, how long, who took part, your notes and its saved chat. */
export function MeetingDetail({ meetingId }: { meetingId: string }) {
  const valid = UUID.test(meetingId);
  const {
    data: meeting,
    error,
    isPending,
    refetch,
    isFetching,
  } = useMeetingDetails(meetingId, valid);

  if (!valid) return <NotFound />;
  if (isPending) return <Loading />;

  if (error || !meeting) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return <NotFound />;
    }
    return (
      <div className="glass space-y-4 rounded-card p-6">
        <p role="alert" className="text-base text-ink">
          {error instanceof ApiError ? error.message : 'Something went wrong. Try again.'}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className={primaryButton}
          >
            Try again
          </button>
          <BackToHistory />
        </div>
      </div>
    );
  }

  const duration =
    meeting.durationSeconds !== null ? formatDuration(meeting.durationSeconds) : null;
  // Not over yet (a live or still-planned meeting reached through its link): offer the way in.
  const canJoin = meeting.status === 'live' || meeting.status === 'scheduled';

  return (
    <div className="max-w-3xl space-y-6">
      <BackToHistory />

      <section aria-labelledby="meeting-title" className="glass space-y-3 rounded-card p-6">
        <h2 id="meeting-title" className="text-[22px] leading-7 font-bold text-purple-800">
          {meeting.title}
        </h2>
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
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <span className="rounded-pill bg-purple-100 px-3 py-1 text-purple-800">
            {outcomeLabel(meeting)}
          </span>
          <span className="rounded-pill bg-purple-100 px-3 py-1 text-purple-800">
            {meeting.isHost ? 'You hosted' : 'You were invited'}
          </span>
        </p>
        <div className="flex flex-wrap items-start gap-3">
          {canJoin && (
            <Link
              href={`/join/${meeting.joinCode}`}
              aria-label={`Join ${meeting.title}`}
              className={primaryButton}
            >
              <Video className="size-5" aria-hidden="true" />
              Join
            </Link>
          )}
          <MeetingActions meeting={meeting} />
        </div>
      </section>

      <People meeting={meeting} />

      <section aria-labelledby="notes-heading" className="glass space-y-3 rounded-card p-6">
        <h3 id="notes-heading" className="text-lg font-semibold text-purple-800">
          My notes
        </h3>
        <p className="text-sm text-ink">Only you can see your notes.</p>
        <NoteEditor
          meetingId={meeting.id}
          label="My notes"
          readOnly={meeting.status === 'cancelled'}
        />
      </section>

      <section aria-labelledby="chat-heading" className="glass space-y-3 rounded-card p-6">
        <h3 id="chat-heading" className="text-lg font-semibold text-purple-800">
          Chat
        </h3>
        <SavedChat meetingId={meeting.id} />
      </section>
    </div>
  );
}
