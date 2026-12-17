'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { secondaryButton } from '@/components/ui/button-styles';
import { useCurrentUser } from '@/features/auth/current-user';
import { useCallSession } from '@/features/call';
import { describeJoinProblem } from '../join-problem';
import { useJoinMeeting, useMeetingDetails } from '../use-meetings';
import { PreJoinPanel } from './PreJoinPanel';

/**
 * The pre-join step for a signed-in member. Joining asks the API for a fresh room token, hands it
 * and the choices made here to the call screen, and goes there. If the host has not let them in
 * yet, there is no token: it says so and the waiting screen takes over.
 */
export function PreJoinScreen({
  code,
  meetingId,
  onWaiting,
}: {
  code: string;
  meetingId: string;
  /** The host has a waiting room and has not let this person in (or no longer has them listed). */
  onWaiting: () => void;
}) {
  const router = useRouter();
  const user = useCurrentUser();
  const join = useJoinMeeting(code);
  const details = useMeetingDetails(meetingId);
  const startCall = useCallSession((state) => state.start);

  return (
    <PreJoinPanel
      title={details.data?.title}
      name={user?.name}
      joining={join.isPending}
      problem={join.isError ? describeJoinProblem(join.error) : null}
      secondaryAction={
        <Link href="/" className={secondaryButton}>
          Cancel
        </Link>
      }
      onJoin={(choices, release) =>
        join.mutate(undefined, {
          onSuccess: (response) => {
            if (response.status === 'waiting') return onWaiting();
            startCall({
              meetingId: response.meetingId,
              code,
              role: response.role,
              token: response.token,
              url: response.url,
              roomName: response.roomName,
              title: details.data?.title,
              expiresAt: response.expiresAt,
              ...choices,
            });
            // The call connects its own devices. Release these so the camera light goes out first.
            release();
            router.push(`/call/${code}`);
          },
        })
      }
    />
  );
}
