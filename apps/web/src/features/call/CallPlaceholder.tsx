'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { primaryButton } from '@/components/ui/button-styles';
import { useCallSession } from './session-store';

/**
 * Stands in for the call screen, which is built in a later step. It proves the hand-off: the
 * token and choices made on pre-join arrive here. After a reload the token is gone (it is kept in
 * memory only), so the person is sent back to pre-join for a fresh one.
 */
export function CallPlaceholder({ code }: { code: string }) {
  const router = useRouter();
  const session = useCallSession((state) => state.session);
  const clear = useCallSession((state) => state.clear);
  const missing = session === null || session.code !== code;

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
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">
      <h2 className="text-[22px] leading-7 font-bold text-purple-800">You are in the room</h2>
      <p className="text-base text-ink">
        You joined as {session.role === 'host' ? 'the host' : 'a participant'}, with your microphone{' '}
        {session.micEnabled ? 'on' : 'off'} and your camera {session.cameraEnabled ? 'on' : 'off'}.
        The video call itself arrives in the next step.
      </p>
      <button
        type="button"
        onClick={() => {
          clear();
          router.push('/');
        }}
        className={primaryButton}
      >
        Leave
      </button>
    </section>
  );
}
