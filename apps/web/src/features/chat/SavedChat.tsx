'use client';

import { useCurrentUser } from '@/features/auth/current-user';
import { groupMessages } from './messages';
import { MessageBubble } from './MessageBubble';
import { useSavedChatHistory } from './use-chat';

/**
 * The saved chat of a meeting, read only, oldest first. It is for looking back, so there is no
 * live connection, no composer and no scroll box: the messages flow with the page.
 */
export function SavedChat({ meetingId, timeZone }: { meetingId: string; timeZone?: string }) {
  const user = useCurrentUser();
  const { data, isPending, isError, refetch, isFetching } = useSavedChatHistory(meetingId);

  if (isPending && !isError) {
    return (
      <p role="status" className="text-base text-ink">
        Loading messages...
      </p>
    );
  }

  if (isError) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-base text-ink">
          The messages could not be loaded.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="min-h-11 rounded-pill border border-purple-200 bg-white px-6 font-semibold text-purple-800 hover:bg-purple-100 disabled:opacity-50"
        >
          Try again
        </button>
      </div>
    );
  }

  if (data.length === 0) {
    return <p className="text-base text-ink">Nobody sent a message in this consultation.</p>;
  }

  return (
    <ol aria-label="Saved chat">
      {groupMessages(data).map(({ message, first, last }) => (
        <MessageBubble
          key={message.id}
          message={message}
          own={message.sender.id === user?.id}
          first={first}
          last={last}
          timeZone={timeZone}
          animated={false}
        />
      ))}
    </ol>
  );
}
