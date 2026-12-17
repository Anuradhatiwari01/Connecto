'use client';

import { ApiError } from '@/lib/api/errors';
import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { MeetingCard } from './MeetingCard';
import { useUpcomingMeetings } from './use-meetings';

function LoadingCards() {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading your consultations...</span>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="glass h-28 rounded-card motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}

/** The upcoming list, with the loading, empty and error states DESIGN.md asks for. */
export function UpcomingMeetings({
  canCreate,
  onStart,
}: {
  canCreate: boolean;
  onStart: () => void;
}) {
  const {
    data,
    error,
    isPending,
    refetch,
    isFetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useUpcomingMeetings();

  if (isPending) return <LoadingCards />;

  if (error) {
    return (
      <div className="glass space-y-4 rounded-card p-6">
        <p role="alert" className="text-base text-ink">
          {error instanceof ApiError ? error.message : 'Something went wrong. Try again.'}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className={primaryButton}
        >
          Try again
        </button>
      </div>
    );
  }

  const meetings = data.pages.flatMap((page) => page.items);

  if (meetings.length === 0) {
    return (
      <div className="glass space-y-4 rounded-card p-6">
        <p className="text-base text-ink">
          {canCreate
            ? 'No upcoming consultations. Start one now or schedule one for later.'
            : 'No upcoming consultations. When someone invites you, it will show up here. You can also join with a code.'}
        </p>
        {canCreate && (
          <button type="button" onClick={onStart} className={primaryButton}>
            Start a consultation
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-4">
        {meetings.map((meeting) => (
          <li key={meeting.id}>
            <MeetingCard meeting={meeting} />
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className={secondaryButton}
        >
          {isFetchingNextPage ? 'Loading...' : 'Show more'}
        </button>
      )}
    </div>
  );
}
