import { describe, expect, it } from 'vitest';

import { formatMeetingTime } from './format';

const now = new Date('2026-12-17T10:00:00Z');

describe('formatMeetingTime', () => {
  it('uses day, month and a 12-hour time, with no year in the current year', () => {
    expect(formatMeetingTime('2026-04-12T18:30:00Z', { now, timeZone: 'UTC' })).toBe(
      '12 April 6:30 PM',
    );
    expect(formatMeetingTime('2026-04-12T00:05:00Z', { now, timeZone: 'UTC' })).toBe(
      '12 April 12:05 AM',
    );
  });

  it('shows the year when it is not this year', () => {
    expect(formatMeetingTime('2027-03-01T09:30:00Z', { now, timeZone: 'UTC' })).toBe(
      '1 March 2027 9:30 AM',
    );
  });

  it('shows the time in the given time zone', () => {
    expect(formatMeetingTime('2026-04-12T18:30:00Z', { now, timeZone: 'Asia/Kolkata' })).toBe(
      '13 April 12:00 AM',
    );
  });

  it('returns an empty string for something that is not a date', () => {
    expect(formatMeetingTime('soon', { now })).toBe('');
  });
});
