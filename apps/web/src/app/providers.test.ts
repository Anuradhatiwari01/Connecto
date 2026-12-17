import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { shouldRetry } from './providers';

describe('shouldRetry', () => {
  it.each([400, 401, 403, 404, 409, 429])('never retries a %i', (status) => {
    expect(shouldRetry(0, new ApiError(status, 'no'))).toBe(false);
  });

  it('retries a 5xx and a network failure twice, then gives up', () => {
    for (const error of [new ApiError(503, 'down'), new ApiError(0, 'offline'), new Error('x')]) {
      expect(shouldRetry(0, error)).toBe(true);
      expect(shouldRetry(1, error)).toBe(true);
      expect(shouldRetry(2, error)).toBe(false);
    }
  });
});
