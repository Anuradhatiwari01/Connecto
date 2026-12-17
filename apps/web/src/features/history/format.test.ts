import { describe, expect, it } from 'vitest';

import { makeMeeting } from '@/testing/app-render';
import {
  attendeesOf,
  displayName,
  formatDuration,
  joinNames,
  outcomeLabel,
  whenOf,
} from './format';

const person = (over: Record<string, unknown>) => ({
  id: String(Math.random()),
  email: 'a@example.com',
  role: 'participant' as const,
  name: null,
  joinedAt: '2026-04-12T18:30:00.000Z',
  leftAt: null,
  ...over,
});

describe('formatDuration', () => {
  it.each([
    [0, 'Under a minute'],
    [59, 'Under a minute'],
    [60, '1 min'],
    [45 * 60 + 59, '45 min'],
    [3600, '1 h'],
    [3600 + 5 * 60, '1 h 5 min'],
    [5 * 3600 + 30 * 60, '5 h 30 min'],
  ])('writes %i seconds as "%s"', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it('writes nothing for a value that is not a duration', () => {
    expect(formatDuration(-1)).toBe('');
    expect(formatDuration(Number.NaN)).toBe('');
  });
});

describe('outcomeLabel', () => {
  it('says what happened to each status', () => {
    expect(outcomeLabel({ status: 'ended' })).toBe('Ended');
    expect(outcomeLabel({ status: 'cancelled' })).toBe('Cancelled');
    expect(outcomeLabel({ status: 'live' })).toBe('Still in progress');
    expect(outcomeLabel({ status: 'scheduled' })).toBe('Did not take place');
  });
});

describe('whenOf', () => {
  it('prefers the start, then the plan, then the creation time', () => {
    const base = { startedAt: null, scheduledAt: null, createdAt: 'c' };
    expect(whenOf({ ...base, startedAt: 's', scheduledAt: 'p' })).toBe('s');
    expect(whenOf({ ...base, scheduledAt: 'p' })).toBe('p');
    expect(whenOf(base)).toBe('c');
  });
});

describe('displayName', () => {
  it('uses the name, falling back to the email', () => {
    expect(displayName({ name: 'Ana', email: 'ana@example.com' })).toBe('Ana');
    expect(displayName({ name: null, email: 'ana@example.com' })).toBe('ana@example.com');
    expect(displayName({ name: '  ', email: 'ana@example.com' })).toBe('ana@example.com');
  });
});

describe('joinNames', () => {
  it('reads as a sentence and keeps the list short', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Ana'])).toBe('Ana');
    expect(joinNames(['Ana', 'Ben'])).toBe('Ana and Ben');
    expect(joinNames(['Ana', 'Ben', 'Cy'])).toBe('Ana, Ben and 1 other');
    expect(joinNames(['Ana', 'Ben', 'Cy', 'Di'])).toBe('Ana, Ben and 2 others');
  });
});

describe('attendeesOf', () => {
  it('names the invitees who joined, by name or email', () => {
    const meeting = makeMeeting({
      isHost: true,
      participants: [
        person({ name: 'Ana' }),
        person({ name: null, email: 'ben@example.com' }),
        person({ name: 'Cy', joinedAt: null }),
      ],
    });
    expect(attendeesOf(meeting)).toBe('Ana and ben@example.com');
  });

  it('says so when invitees were asked but none joined', () => {
    const meeting = makeMeeting({
      isHost: true,
      participants: [person({ joinedAt: null })],
    });
    expect(attendeesOf(meeting)).toBe('No invitee joined');
  });

  it('says so when nobody else was invited', () => {
    expect(attendeesOf(makeMeeting({ isHost: true, participants: [] }))).toBe(
      'No one else was invited',
    );
  });

  it('shows nothing to an invitee, who is given only their own entry', () => {
    const meeting = makeMeeting({ isHost: false, participants: [person({})] });
    expect(attendeesOf(meeting)).toBeNull();
  });
});
