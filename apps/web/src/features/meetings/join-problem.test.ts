import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { describeJoinProblem } from './join-problem';

describe('describeJoinProblem', () => {
  it('explains a 404 as unknown or not invited, without saying which', () => {
    const problem = describeJoinProblem(new ApiError(404, 'Meeting not found'));
    expect(problem.kind).toBe('not-found');
    expect(problem.message).toMatch(/check the code/i);
    expect(problem.message).toMatch(/invite/i);
    expect(problem.canRetry).toBe(false);
  });

  it('says when a too-early meeting opens, in the DESIGN date format', () => {
    const problem = describeJoinProblem(
      new ApiError(409, 'The meeting opens at 2999-04-12T12:00:00.000Z'),
    );
    expect(problem.kind).toBe('too-early');
    expect(problem.message).toMatch(/^You can join from 12 April 2999 \d{1,2}:\d{2} [AP]M\./);
    expect(problem.canRetry).toBe(true);
  });

  it('still helps when the opening time cannot be read', () => {
    const problem = describeJoinProblem(new ApiError(409, 'not yet'));
    expect(problem.kind).toBe('too-early');
    expect(problem.message).toBe('Come back closer to the start time.');
  });

  it('tells a cancelled meeting from one that has ended', () => {
    expect(describeJoinProblem(new ApiError(410, 'This meeting was cancelled')).kind).toBe(
      'cancelled',
    );
    expect(describeJoinProblem(new ApiError(410, 'This meeting has ended')).kind).toBe('ended');
    expect(describeJoinProblem(new ApiError(410, 'This meeting has ended')).canRetry).toBe(false);
  });

  it('says plainly when the host refused someone, and does not offer another try', () => {
    const denied = describeJoinProblem(
      new ApiError(403, 'The host did not admit you to this meeting'),
    );

    expect(denied).toMatchObject({ kind: 'denied', canRetry: false });
    expect(denied.title).toBe('The host did not let you in');
  });

  it('treats a 403 as waiting for the host, or a passcode this page cannot take', () => {
    const waiting = describeJoinProblem(new ApiError(403, 'Waiting for the host to admit you'));
    expect(waiting.kind).toBe('not-admitted');
    expect(waiting.canRetry).toBe(true);
    const passcode = describeJoinProblem(new ApiError(403, 'Incorrect passcode'));
    expect(passcode.message).toMatch(/passcode/i);
  });

  it('passes on the connection message for status 0 and allows a retry', () => {
    const problem = describeJoinProblem(new ApiError(0, 'Could not reach the server.'));
    expect(problem).toMatchObject({
      kind: 'offline',
      message: 'Could not reach the server.',
      canRetry: true,
    });
  });

  it('hides anything else behind a generic message', () => {
    for (const error of [new ApiError(500, 'stack trace'), new Error('boom'), undefined]) {
      const problem = describeJoinProblem(error);
      expect(problem.kind).toBe('unavailable');
      expect(problem.message).not.toMatch(/stack|boom/);
      expect(problem.canRetry).toBe(true);
    }
  });
});
