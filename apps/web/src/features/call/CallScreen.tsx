'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { CallCard, CallView } from './CallView';
import { useCallSession, type CallSession } from './session-store';

/**
 * The call screen of a signed-in member. It connects with the token pre-join left in memory. With
 * no token (a reload, or a link opened directly) it sends the person to pre-join for a fresh one.
 */
export function CallScreen({ code }: { code: string }) {
  const router = useRouter();
  const session = useCallSession((state) => state.session);
  const clear = useCallSession((state) => state.clear);

  // The session is kept here once it is seen. Dropping it from the store when the call ends must
  // not take the call (and what it shows afterwards) off the screen, or look like a lost session.
  const [kept, setKept] = useState<CallSession | null>(null);
  const current = session !== null && session.code === code ? session : null;
  if (current !== null && current !== kept) setKept(current);
  const active = current ?? kept;
  const missing = active === null;

  useEffect(() => {
    if (missing) router.replace(`/join/${code}`);
  }, [missing, router, code]);

  if (missing) {
    return (
      <p role="status" className="text-base text-ink">
        Taking you back to check your camera and microphone...
      </p>
    );
  }

  return (
    <CallView
      session={active}
      canEndForAll={active.role === 'host'}
      canTakeNotes
      // Whatever way the call ended, the room token is of no further use. Drop it.
      onExit={clear}
      onLeft={() => router.push('/')}
      renderEnded={(notice) => (
        <CallCard>
          <h2 className="text-[22px] leading-7 font-bold text-purple-800">{notice.title}</h2>
          <p className="text-base text-ink">{notice.message}</p>
          <div className="flex flex-wrap gap-3">
            {notice.canRejoin && (
              <Link href={`/join/${code}`} className={primaryButton}>
                Rejoin
              </Link>
            )}
            <Link href="/" className={notice.canRejoin ? secondaryButton : primaryButton}>
              Back to home
            </Link>
          </div>
        </CallCard>
      )}
    />
  );
}
