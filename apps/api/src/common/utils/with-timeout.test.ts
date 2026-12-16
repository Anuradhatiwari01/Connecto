import { describe, expect, it } from 'vitest';

import { withTimeout } from './with-timeout';

describe('withTimeout', () => {
  it('returns the result when the work finishes in time', async () => {
    await expect(withTimeout(Promise.resolve('done'), 50, 'work')).resolves.toBe('done');
  });

  it('passes through the work error', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), 50, 'work')).rejects.toThrow(
      'boom',
    );
  });

  it('rejects with the label when the work hangs', async () => {
    const hangs = new Promise<never>(() => undefined);
    await expect(withTimeout(hangs, 10, 'redis ping')).rejects.toThrow(
      'redis ping timed out after 10ms',
    );
  });
});
