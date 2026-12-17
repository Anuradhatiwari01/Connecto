'use client';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { ApiError } from '@/lib/api/errors';
import { usePastMeetings } from '@/features/meetings';
import { HistoryCard } from './HistoryCard';

function LoadingCards() {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading your past consultations...</span>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="glass h-32 rounded-card motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}

/** The meetings that are over, latest first, with the loading, empty and error states. */
export function PastMeetings() {
  const {
    data,
    error,
    isPending,
    refetch,
    isFetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = usePastMeetings();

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
      <div className="glass rounded-card p-6">
        <p className="text-base text-ink">
          No past consultations yet. Once a consultation you hosted or were invited to is over, it
          will be listed here with its chat.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-4">
        {meetings.map((meeting) => (
          <li key={meeting.id}>
            <HistoryCard meeting={meeting} />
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
