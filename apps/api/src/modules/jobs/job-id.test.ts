import { describe, expect, it } from 'vitest';

import { assertJobId } from './job-id';
import { defineQueue } from './job-queue';

describe('assertJobId', () => {
  it.each([
    'reminder-4f1c9a2e-24h',
    'invite.meeting-1.dana@example.com',
    'a',
    'x'.repeat(200),
    'ids+with=signs_1',
  ])('accepts %s', (id) => {
    expect(assertJobId(id)).toBe(id);
  });

  it.each([
    ['empty', ''],
    ['a colon, which BullMQ forbids', 'meeting:1'],
    ['digits only, which BullMQ reads as a number', '12345'],
    ['a space', 'two words'],
    ['a slash', 'a/b'],
    ['too long', 'x'.repeat(201)],
  ])('rejects %s', (_label, id) => {
    expect(() => assertJobId(id)).toThrow(/Invalid job id/);
  });
});

describe('defineQueue', () => {
  it('returns a named queue', () => {
    expect(defineQueue<{ to: string }>('email').name).toBe('email');
  });

  it.each(['', 'Email', '1email', 'with space', 'with:colon', 'a'.repeat(64)])(
    'rejects the name "%s"',
    (name) => {
      expect(() => defineQueue(name)).toThrow(/Invalid queue name/);
    },
  );
});
