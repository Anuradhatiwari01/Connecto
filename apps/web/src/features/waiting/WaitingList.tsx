'use client';

import { useEffect, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { formatWaited } from './format';
import type { WaitingEntry } from './types';

/** The current time, refreshed so "waiting 3 min" does not go stale on screen. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * The host's view of the waiting room: who is waiting, for how long, and Admit or Deny for each.
 * Shows nothing when nobody waits.
 */
export function WaitingList({
  entries,
  pending,
  failed,
  onDecide,
}: {
  entries: readonly WaitingEntry[];
  /** A decision is being sent. The buttons wait, so one person is not answered twice. */
  pending: boolean;
  failed: boolean;
  onDecide: (participantId: string, verb: 'admit' | 'deny') => void;
}) {
  const now = useNow(30_000);
  if (entries.length === 0) return null;

  return (
    <section aria-label="Waiting room" className="mb-4 border-b border-purple-200 pb-4">
      <h3 className="text-lg font-semibold text-purple-800">
        Waiting to join <span className="font-normal text-ink">({entries.length})</span>
      </h3>
      <ul className="mt-2 divide-y divide-purple-200">
        {entries.map((entry) => (
          <li key={entry.participantId} className="space-y-2 py-3">
            <p className="font-medium text-purple-800">
              {entry.name}
              {entry.guest && <span className="font-normal text-ink"> (guest)</span>}
              <span className="block text-sm font-normal text-ink">
                Waiting {formatWaited(entry.waitingSince, now)}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                aria-label={`Admit ${entry.name}`}
                onClick={() => onDecide(entry.participantId, 'admit')}
                className={primaryButton}
              >
                Admit
              </button>
              <button
                type="button"
                disabled={pending}
                aria-label={`Deny ${entry.name}`}
                onClick={() => onDecide(entry.participantId, 'deny')}
                className={secondaryButton}
              >
                Deny
              </button>
            </div>
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          Could not send that answer. The list is up to date again; try once more.
        </p>
      )}
    </section>
  );
}
