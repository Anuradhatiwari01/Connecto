'use client';

import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { getAccessToken } from '@/features/auth/token';
import { WaitingScreen } from '@/features/waiting';
import { ApiError } from '@/lib/api/errors';
import { DENIED_MESSAGE, describeJoinProblem } from './join-problem';
import { parseJoinInput } from './join-input';
import { PreJoinScreen } from './prejoin/PreJoinScreen';
import { checkJoin, useJoinCheck, useMeetingDetails } from './use-meetings';

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">{children}</section>
  );
}

/**
 * What /join/<code> shows. It asks the API whether this person may join and explains a refusal;
 * if they may, it shows the pre-join screen, and if the host has a waiting room it shows the
 * waiting screen first. The check comes first so a cancelled or ended meeting is explained before
 * anyone is asked for their camera.
 */
export function JoinScreen({ code }: { code: string }) {
  const router = useRouter();
  const normalized = parseJoinInput(code);
  const check = useJoinCheck(normalized ?? '', normalized !== null);
  const meetingId = check.data?.meetingId ?? '';
  const details = useMeetingDetails(meetingId, meetingId !== '');
  // Null until the waiting room says something: then the check's own answer decides.
  const [waiting, setWaiting] = useState<boolean | null>(null);
  // Something that went wrong after the check: the host refused, or asking again failed.
  const [failure, setFailure] = useState<unknown>(null);

  if (normalized === null || check.isError || failure) {
    // A code that cannot exist is answered like an unknown one, without a request.
    const error = normalized === null ? new ApiError(404, '') : (failure ?? check.error);
    const problem = describeJoinProblem(error);
    const canRetry = problem.canRetry && normalized !== null && !failure;
    return (
      <Card>
        <h2 className="flex items-center gap-3 text-[22px] leading-7 font-bold text-purple-800">
          <CircleAlert className="size-6 shrink-0" aria-hidden="true" />
          {problem.title}
        </h2>
        <p role="alert" className="text-base text-ink">
          {problem.message}
        </p>
        <div className="flex flex-wrap gap-3">
          {canRetry && (
            <button
              type="button"
              onClick={() => void check.refetch()}
              disabled={check.isFetching}
              className={primaryButton}
            >
              Try again
            </button>
          )}
          <Link href="/" className={canRetry ? secondaryButton : primaryButton}>
            Back to home
          </Link>
        </div>
      </Card>
    );
  }

  if (check.isPending) {
    return (
      <Card>
        <p role="status" className="text-base text-ink">
          Checking your invitation...
        </p>
      </Card>
    );
  }

  if (waiting ?? check.data.status === 'waiting') {
    return (
      <WaitingScreen
        meetingId={check.data.meetingId}
        title={details.data?.title}
        getToken={getAccessToken}
        rejoin={() => checkJoin(normalized).then((result) => result.status)}
        onAdmitted={() => setWaiting(false)}
        onDenied={() => setFailure(new ApiError(403, DENIED_MESSAGE))}
        onProblem={setFailure}
        onCancel={() => router.push('/')}
      />
    );
  }

  return (
    <PreJoinScreen
      code={normalized}
      meetingId={check.data.meetingId}
      onWaiting={() => setWaiting(true)}
    />
  );
}
