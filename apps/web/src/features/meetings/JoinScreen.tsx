'use client';

import { CircleAlert } from 'lucide-react';
import Link from 'next/link';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { ApiError } from '@/lib/api/errors';
import { describeJoinProblem } from './join-problem';
import { parseJoinInput } from './join-input';
import { PreJoinScreen } from './prejoin/PreJoinScreen';
import { useJoinCheck } from './use-meetings';

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">{children}</section>
  );
}

/**
 * What /join/<code> shows. It asks the API whether this person may join and explains a refusal;
 * if they may, it shows the pre-join screen. The check comes first so a cancelled or ended
 * meeting is explained before anyone is asked for their camera.
 */
export function JoinScreen({ code }: { code: string }) {
  const normalized = parseJoinInput(code);
  const check = useJoinCheck(normalized ?? '', normalized !== null);

  if (normalized === null || check.isError) {
    // A code that cannot exist is answered like an unknown one, without a request.
    const problem = describeJoinProblem(normalized === null ? new ApiError(404, '') : check.error);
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
          {problem.canRetry && normalized !== null && (
            <button
              type="button"
              onClick={() => void check.refetch()}
              disabled={check.isFetching}
              className={primaryButton}
            >
              Try again
            </button>
          )}
          <Link
            href="/"
            className={problem.canRetry && normalized !== null ? secondaryButton : primaryButton}
          >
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

  return <PreJoinScreen code={normalized} meetingId={check.data.meetingId} />;
}
