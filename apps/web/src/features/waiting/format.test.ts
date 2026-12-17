import { describe, expect, it } from 'vitest';

import { formatWaited, waitingAnnouncement } from './format';

const NOW = new Date('2026-12-17T10:00:00Z').getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const entry = (name: string) => ({
  participantId: name,
  name,
  guest: false,
  waitingSince: ago(0),
});

describe('formatWaited', () => {
  it.each([
    [0, 'just now'],
    [59_000, 'just now'],
    [60_000, '1 min'],
    [5 * 60_000 + 30_000, '5 min'],
    [60 * 60_000, '1 h 0 min'],
    [135 * 60_000, '2 h 15 min'],
  ])('says %i ms as "%s"', (ms, text) => {
    expect(formatWaited(ago(ms), NOW)).toBe(text);
  });

  it('does not show a negative wait when the clocks differ a little', () => {
    expect(formatWaited(ago(-5_000), NOW)).toBe('just now');
  });
});

describe('waitingAnnouncement', () => {
  it('is empty when nobody waits', () => {
    expect(waitingAnnouncement([])).toBe('');
  });

  it('names one person, and counts the rest', () => {
    expect(waitingAnnouncement([entry('Priya')])).toBe('Priya is waiting to be admitted.');
    expect(waitingAnnouncement([entry('Priya'), entry('Sam')])).toBe(
      'Priya and 1 other are waiting to be admitted.',
    );
    expect(waitingAnnouncement([entry('Priya'), entry('Sam'), entry('Lee')])).toBe(
      'Priya and 2 others are waiting to be admitted.',
    );
  });
});
