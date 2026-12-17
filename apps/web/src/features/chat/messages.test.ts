import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import {
  checkDraft,
  describeSendError,
  formatMessageTime,
  groupMessages,
  MAX_MESSAGE_LENGTH,
  mergeMessages,
  TOO_LONG_MESSAGE,
} from './messages';
import type { ChatMessage } from './types';

function msg(id: string, at: string, sender = 'u1', text = id): ChatMessage {
  return { id, meetingId: 'm1', sender: { id: sender, name: sender }, text, createdAt: at };
}

describe('mergeMessages', () => {
  it('puts messages oldest first, whatever order they arrive in', () => {
    const a = msg('a', '2026-12-01T10:00:00.000Z');
    const b = msg('b', '2026-12-01T10:01:00.000Z');
    const c = msg('c', '2026-12-01T10:02:00.000Z');

    expect(mergeMessages([c], [a, b]).map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps one copy of a message that arrives twice', () => {
    const a = msg('a', '2026-12-01T10:00:00.000Z');

    expect(mergeMessages([a], [a, { ...a }])).toHaveLength(1);
  });

  it('orders messages with the same time by id, as the API does', () => {
    const at = '2026-12-01T10:00:00.000Z';

    expect(mergeMessages([msg('b', at)], [msg('a', at)]).map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('does not change its inputs', () => {
    const current = [msg('b', '2026-12-01T10:01:00.000Z')];
    mergeMessages(current, [msg('a', '2026-12-01T10:00:00.000Z')]);

    expect(current).toHaveLength(1);
  });
});

describe('groupMessages', () => {
  it('groups runs from one person who write close together', () => {
    const items = groupMessages([
      msg('a', '2026-12-01T10:00:00.000Z', 'u1'),
      msg('b', '2026-12-01T10:01:00.000Z', 'u1'),
      msg('c', '2026-12-01T10:02:00.000Z', 'u2'),
    ]);

    expect(items.map((i) => [i.first, i.last])).toEqual([
      [true, false],
      [false, true],
      [true, true],
    ]);
  });

  it('starts a new group after a long pause', () => {
    const items = groupMessages([
      msg('a', '2026-12-01T10:00:00.000Z', 'u1'),
      msg('b', '2026-12-01T10:10:00.000Z', 'u1'),
    ]);

    expect(items.map((i) => i.first)).toEqual([true, true]);
  });

  it('handles no messages and one message', () => {
    expect(groupMessages([])).toEqual([]);
    expect(groupMessages([msg('a', '2026-12-01T10:00:00.000Z')])).toMatchObject([
      { first: true, last: true },
    ]);
  });
});

describe('formatMessageTime', () => {
  it('shows the hour and minute in the given time zone', () => {
    expect(formatMessageTime('2026-12-01T18:30:00.000Z', 'UTC')).toBe('6:30 PM');
    expect(formatMessageTime('2026-12-01T18:30:00.000Z', 'Asia/Kolkata')).toBe('12:00 AM');
  });

  it('shows nothing for a time it cannot read', () => {
    expect(formatMessageTime('not a time')).toBe('');
  });
});

describe('checkDraft', () => {
  it('trims the text', () => {
    expect(checkDraft('  hello  ')).toEqual({ ok: true, text: 'hello' });
  });

  it('refuses an empty or blank draft', () => {
    expect(checkDraft('')).toEqual({ ok: false, reason: 'empty' });
    expect(checkDraft(' \n\t ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('allows exactly the limit and refuses one more', () => {
    expect(checkDraft('a'.repeat(MAX_MESSAGE_LENGTH)).ok).toBe(true);
    expect(checkDraft('a'.repeat(MAX_MESSAGE_LENGTH + 1))).toEqual({
      ok: false,
      reason: 'too-long',
    });
  });

  it('drops NUL characters, which the database cannot store', () => {
    expect(checkDraft('he\u0000llo')).toEqual({ ok: true, text: 'hello' });
    expect(checkDraft('\u0000\u0000')).toEqual({ ok: false, reason: 'empty' });
  });

  it('keeps line breaks inside the text', () => {
    expect(checkDraft('one\ntwo')).toEqual({ ok: true, text: 'one\ntwo' });
  });
});

describe('describeSendError', () => {
  it.each([
    [0, /Could not reach the server/],
    [400, new RegExp(TOO_LONG_MESSAGE.slice(0, 20))],
    [403, /no longer send/],
    [404, /no longer send/],
    [410, /read only/],
    [429, /too quickly/],
    [500, /Could not send/],
  ])('explains status %i', (status, pattern) => {
    expect(describeSendError(new ApiError(status, 'server words'))).toMatch(pattern);
  });

  it('does not repeat what the server said', () => {
    expect(describeSendError(new ApiError(500, 'secret detail'))).not.toContain('secret');
  });

  it('copes with something that is not an API error', () => {
    expect(describeSendError(new Error('boom'))).toMatch(/Could not send/);
  });
});
