import { describe, expect, it } from 'vitest';

import {
  createMeetingSchema,
  MAX_INVITEES,
  parseInvitees,
  toCreateBody,
  toEditValues,
  toUpdateBody,
  type CreateMeetingValues,
} from './create-meeting-form';
import type { Meeting } from './types';

const NOW = new Date('2026-12-17T10:00:00').getTime();
const schema = createMeetingSchema(() => NOW);

const base: CreateMeetingValues = {
  title: 'Follow-up',
  when: 'now',
  scheduledAt: '',
  invitees: '',
  waitingRoom: false,
};

function errors(values: Partial<CreateMeetingValues>) {
  const result = schema.safeParse({ ...base, ...values });
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

describe('parseInvitees', () => {
  it('splits on commas, semicolons, spaces and new lines, lower-cases and drops repeats', () => {
    expect(parseInvitees('A@x.com, b@x.com;\nC@x.com  a@X.com\n\n')).toEqual([
      'a@x.com',
      'b@x.com',
      'c@x.com',
    ]);
    expect(parseInvitees('   ')).toEqual([]);
  });
});

describe('createMeetingSchema', () => {
  it('accepts an instant meeting with only a title', () => {
    expect(errors({})).toEqual({});
  });

  it('needs a title of 1 to 200 characters after trimming', () => {
    expect(errors({ title: '   ' }).title).toBe('Enter a title.');
    expect(errors({ title: 'x'.repeat(201) }).title).toBe('Use 200 characters or fewer.');
    expect(errors({ title: 'x'.repeat(200) })).toEqual({});
  });

  it('needs a time when scheduling, but not for an instant meeting', () => {
    expect(errors({ when: 'later', scheduledAt: '' }).scheduledAt).toBe('Choose a date and time.');
    expect(errors({ when: 'now', scheduledAt: '' })).toEqual({});
  });

  it('refuses a time in the past or more than two years ahead, like the API', () => {
    expect(errors({ when: 'later', scheduledAt: '2026-12-17T09:59' }).scheduledAt).toBe(
      'Choose a time in the future.',
    );
    expect(errors({ when: 'later', scheduledAt: '2029-01-01T09:00' }).scheduledAt).toBe(
      'Choose a time within the next two years.',
    );
    expect(errors({ when: 'later', scheduledAt: '2026-12-17T10:30' })).toEqual({});
  });

  it('ignores a leftover time when the meeting is instant', () => {
    expect(errors({ when: 'now', scheduledAt: '2020-01-01T00:00' })).toEqual({});
  });

  it('names the first bad invitee and counts the rest', () => {
    expect(errors({ invitees: 'ok@x.com, nope' }).invitees).toBe(
      'nope is not a valid email address.',
    );
    expect(errors({ invitees: 'one, two, three' }).invitees).toBe(
      'one and 2 more are not valid email addresses.',
    );
  });

  it('allows up to 50 distinct invitees, not 51', () => {
    const make = (n: number) => Array.from({ length: n }, (_, i) => `p${i}@x.com`).join(', ');
    expect(errors({ invitees: make(MAX_INVITEES) })).toEqual({});
    expect(errors({ invitees: make(MAX_INVITEES + 1) }).invitees).toBe('Invite up to 50 people.');
    expect(errors({ invitees: `${make(MAX_INVITEES)}, P0@X.com` })).toEqual({});
  });
});

describe('toCreateBody', () => {
  it('sends only a trimmed title for an instant meeting', () => {
    expect(toCreateBody({ ...base, title: '  Follow-up  ' })).toEqual({ title: 'Follow-up' });
  });

  it('sends the schedule as an ISO time with an offset, and clean invitees', () => {
    const body = toCreateBody({
      ...base,
      when: 'later',
      scheduledAt: '2027-03-01T09:30',
      invitees: 'A@x.com, a@x.com',
    });
    expect(body.scheduledAt).toBe(new Date('2027-03-01T09:30').toISOString());
    expect(body.scheduledAt).toMatch(/Z$/);
    expect(body.invitees).toEqual(['a@x.com']);
  });
});

describe('keeping an existing time', () => {
  const past = '2026-12-17T09:50';
  const values = { ...base, when: 'later' as const, scheduledAt: past };

  it('rejects a time in the past when it is new', () => {
    expect(errors(values).scheduledAt).toBe('Choose a time in the future.');
  });

  it('accepts the same time when it is the one the meeting already has', () => {
    const keep = createMeetingSchema(() => NOW, past);
    expect(keep.safeParse(values).success).toBe(true);
  });

  it('still checks a different time', () => {
    const keep = createMeetingSchema(() => NOW, past);
    const result = keep.safeParse({ ...values, scheduledAt: '2026-12-17T09:40' });
    expect(result.success).toBe(false);
  });
});

const meeting: Pick<Meeting, 'title' | 'scheduledAt' | 'participants' | 'waitingRoomEnabled'> = {
  title: 'Follow-up',
  waitingRoomEnabled: true,
  scheduledAt: '2027-03-01T09:30:00.000Z',
  participants: [
    { id: 'p0', email: 'host@x.com', role: 'host', name: 'Host', joinedAt: null, leftAt: null },
    { id: 'p1', email: 'a@x.com', role: 'participant', name: null, joinedAt: null, leftAt: null },
    { id: 'p2', email: 'b@x.com', role: 'participant', name: null, joinedAt: null, leftAt: null },
  ],
};

describe('toEditValues', () => {
  it('fills the form from the meeting, without the host as an invitee', () => {
    const values = toEditValues(meeting as Meeting);

    expect(values).toMatchObject({
      title: 'Follow-up',
      when: 'later',
      invitees: 'a@x.com, b@x.com',
      waitingRoom: true,
    });
    expect(new Date(values.scheduledAt).toISOString().slice(0, 16)).toBe('2027-03-01T09:30');
  });

  it('treats a meeting without a time as instant', () => {
    expect(toEditValues({ ...meeting, scheduledAt: null } as Meeting)).toMatchObject({
      when: 'now',
      scheduledAt: '',
    });
  });
});

describe('the waiting room switch', () => {
  it('is sent on create only when it is on', () => {
    expect(toCreateBody({ ...base, waitingRoom: true })).toEqual({
      title: 'Follow-up',
      waitingRoomEnabled: true,
    });
    expect(toCreateBody(base)).not.toHaveProperty('waitingRoomEnabled');
  });

  it('is sent on edit when it changed, either way', () => {
    const on = toEditValues(meeting as Meeting);
    const off = toEditValues({ ...meeting, waitingRoomEnabled: false } as Meeting);

    expect(toUpdateBody({ ...on, waitingRoom: false }, on)).toEqual({ waitingRoomEnabled: false });
    expect(toUpdateBody({ ...off, waitingRoom: true }, off)).toEqual({ waitingRoomEnabled: true });
    expect(toUpdateBody(on, on)).toEqual({});
  });
});

describe('toUpdateBody', () => {
  const initial = toEditValues(meeting as Meeting);

  it('is empty when nothing changed, so nothing is sent', () => {
    expect(toUpdateBody(initial, initial)).toEqual({});
  });

  it('is empty when the invitees are only reordered, re-cased or repeated', () => {
    expect(toUpdateBody({ ...initial, invitees: 'B@x.com\nA@x.com, a@x.com' }, initial)).toEqual(
      {},
    );
  });

  it('sends only the title when only the title changed', () => {
    expect(toUpdateBody({ ...initial, title: '  New title ' }, initial)).toEqual({
      title: 'New title',
    });
  });

  it('sends the new time as an ISO time with an offset', () => {
    const body = toUpdateBody({ ...initial, scheduledAt: '2027-04-02T10:15' }, initial);

    expect(body).toEqual({ scheduledAt: new Date('2027-04-02T10:15').toISOString() });
  });

  it('never sends a time for an instant meeting', () => {
    const instant = toEditValues({ ...meeting, scheduledAt: null } as Meeting);
    expect(toUpdateBody({ ...instant, scheduledAt: '2027-04-02T10:15' }, instant)).toEqual({});
  });

  it('sends the whole invitee list when it changed, including when it is emptied', () => {
    expect(toUpdateBody({ ...initial, invitees: 'a@x.com, c@x.com' }, initial)).toEqual({
      invitees: ['a@x.com', 'c@x.com'],
    });
    expect(toUpdateBody({ ...initial, invitees: '' }, initial)).toEqual({ invitees: [] });
  });
});
