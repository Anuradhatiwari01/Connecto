'use client';

import { Hourglass } from 'lucide-react';

import { secondaryButton } from '@/components/ui/button-styles';
import type { TokenGetter } from '@/lib/realtime/open-socket';
import type { WaitingCheck } from './types';
import { useWaiter } from './use-waiter';

/**
 * What someone sees while the host has not let them in. Waiting is a state, not an error: the
 * screen stays calm, says what is happening, and moves on by itself when the host answers
 * (`onAdmitted`, `onDenied`). Leaving tells the host they are gone.
 */
export function WaitingScreen({
  meetingId,
  title,
  getToken,
  rejoin,
  onAdmitted,
  onDenied,
  onProblem,
  onCancel,
}: {
  meetingId: string;
  title?: string;
  getToken: TokenGetter;
  rejoin: () => Promise<WaitingCheck>;
  onAdmitted: () => void;
  onDenied: () => void;
  onProblem: (error: unknown) => void;
  /** Runs after the person asked to leave the waiting room. */
  onCancel: () => void;
}) {
  const { status, leave } = useWaiter({
    meetingId,
    getToken,
    rejoin,
    onAdmitted,
    onDenied,
    onProblem,
  });

  return (
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">
      <h2 className="flex items-center gap-3 text-[22px] leading-7 font-bold text-purple-800">
        <Hourglass
          className="size-6 shrink-0 animate-pulse motion-reduce:animate-none"
          aria-hidden="true"
        />
        Waiting for the host
      </h2>
      {title && <p className="text-base text-ink">{title}</p>}
      <p role="status" className="text-base text-ink">
        {status === 'reconnecting'
          ? 'Reconnecting... you keep your place in line.'
          : 'The host will let you in soon. You can stay on this page, it will change by itself.'}
      </p>
      <button
        type="button"
        className={secondaryButton}
        onClick={() => {
          leave();
          onCancel();
        }}
      >
        Leave the waiting room
      </button>
    </section>
  );
}
