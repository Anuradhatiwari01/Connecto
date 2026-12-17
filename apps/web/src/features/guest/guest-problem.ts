import { describeJoinProblem, type JoinProblem } from '@/features/meetings';
import { ApiError } from '@/lib/api/errors';

/**
 * Turns a failed guest join into words a guest can act on. A guest has no account to blame, so a
 * link that does not work is explained as a link, and the way forward is the host.
 */
export function describeGuestJoinProblem(error: unknown): JoinProblem {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return {
        kind: 'not-found',
        title: 'This link does not work',
        message:
          'It may have expired, been replaced by a newer one, or been withdrawn. Ask the host to send you a new link.',
        canRetry: false,
      };
    }
    if (error.status === 429) {
      return {
        kind: 'unavailable',
        title: 'Too many attempts',
        message: 'Wait a minute, then try again.',
        canRetry: true,
      };
    }
    if (error.status === 400) {
      return {
        kind: 'unavailable',
        title: 'We could not use that name',
        message: 'Go back and check the name you entered, then try again.',
        canRetry: true,
      };
    }
  }
  return describeJoinProblem(error);
}

/** A link that cannot work however often it is tried, so the screen is replaced, not annotated. */
export function isDeadEnd(problem: JoinProblem): boolean {
  return problem.kind === 'not-found' || problem.kind === 'cancelled' || problem.kind === 'ended';
}
