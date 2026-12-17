import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { describeGuestJoinProblem, isDeadEnd } from './guest-problem';

describe('describeGuestJoinProblem', () => {
  it('explains a link that does not work as a link, and sends the guest to the host', () => {
    const problem = describeGuestJoinProblem(new ApiError(404, 'Meeting not found'));

    expect(problem.title).toBe('This link does not work');
    expect(problem.message).toMatch(/Ask the host to send you a new link/);
    expect(problem.message).not.toMatch(/sign|account|email address you/i);
    expect(problem.canRetry).toBe(false);
    expect(isDeadEnd(problem)).toBe(true);
  });

  it('says to wait when there were too many attempts', () => {
    const problem = describeGuestJoinProblem(new ApiError(429, 'Too Many Requests'));

    expect(problem.message).toBe('Wait a minute, then try again.');
    expect(problem.canRetry).toBe(true);
    expect(isDeadEnd(problem)).toBe(false);
  });

  it('points at the name when the API refuses it', () => {
    const problem = describeGuestJoinProblem(new ApiError(400, 'name must be shorter'));

    expect(problem.title).toBe('We could not use that name');
    expect(isDeadEnd(problem)).toBe(false);
  });

  it('keeps the members’ wording for a meeting that is early, cancelled or ended', () => {
    const early = describeGuestJoinProblem(
      new ApiError(409, 'The meeting opens at 2999-01-01T10:00:00.000Z'),
    );
    const cancelled = describeGuestJoinProblem(new ApiError(410, 'This meeting was cancelled'));
    const ended = describeGuestJoinProblem(new ApiError(410, 'This meeting has ended'));

    expect(early.kind).toBe('too-early');
    expect(isDeadEnd(early)).toBe(false);
    expect(early.canRetry).toBe(true);
    expect(cancelled.kind).toBe('cancelled');
    expect(isDeadEnd(cancelled)).toBe(true);
    expect(ended.kind).toBe('ended');
    expect(isDeadEnd(ended)).toBe(true);
  });

  it('is retryable when offline or on an unexpected error', () => {
    expect(describeGuestJoinProblem(new ApiError(0, 'offline')).canRetry).toBe(true);
    expect(describeGuestJoinProblem(new Error('boom')).canRetry).toBe(true);
    expect(describeGuestJoinProblem(null).canRetry).toBe(true);
  });
});
