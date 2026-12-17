import { describe, expect, it } from 'vitest';

import { describeMediaError, unsupportedError } from './media-errors';

const named = (name: string) => ({ name });

describe('describeMediaError', () => {
  it.each(['NotAllowedError', 'PermissionDeniedError', 'SecurityError'])(
    'treats %s as blocked and says where to allow it',
    (name) => {
      const problem = describeMediaError(named(name), 'camera');
      expect(problem.kind).toBe('denied');
      expect(problem.message).toBe(
        "Camera access is blocked. Allow camera access for this site in your browser's address bar or settings, then try again.",
      );
    },
  );

  it.each(['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError'])(
    'treats %s as not found, in the words DESIGN.md gives',
    (name) => {
      const problem = describeMediaError(named(name), 'camera');
      expect(problem.kind).toBe('not-found');
      expect(problem.message).toBe(
        'Camera not found. Check that it is connected and allowed in your browser settings.',
      );
    },
  );

  it.each(['NotReadableError', 'TrackStartError', 'AbortError'])(
    'treats %s as in use by another app',
    (name) => {
      const problem = describeMediaError(named(name), 'microphone');
      expect(problem.kind).toBe('in-use');
      expect(problem.message).toBe(
        'Microphone is in use by another app. Close that app, then try again.',
      );
    },
  );

  it('names the right device in every message', () => {
    expect(describeMediaError(named('NotFoundError'), 'microphone').message).toMatch(
      /^Microphone not found/,
    );
    expect(describeMediaError(named('NotAllowedError'), 'microphone').message).toMatch(
      /microphone access/,
    );
  });

  it('explains a browser with no media support', () => {
    const problem = describeMediaError(unsupportedError(), 'camera');
    expect(problem.kind).toBe('unsupported');
    expect(problem.message).toMatch(/https/);
  });

  it('gives a generic, retryable message for anything else, without leaking details', () => {
    for (const error of [new Error('internal detail'), undefined, 'text', null]) {
      const problem = describeMediaError(error, 'camera');
      expect(problem.kind).toBe('unknown');
      expect(problem.message).toBe('We could not start your camera. Try again.');
    }
  });
});
