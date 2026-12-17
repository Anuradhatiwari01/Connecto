import { describe, expect, it } from 'vitest';

import {
  createMeetingSchema,
  MAX_INVITEES,
  parseInvitees,
  toCreateBody,
  type CreateMeetingValues,
} from './create-meeting-form';

const NOW = new Date('2026-12-17T10:00:00').getTime();
const schema = createMeetingSchema(() => NOW);

const base: CreateMeetingValues = {
  title: 'Follow-up',
  when: 'now',
  scheduledAt: '',
  invitees: '',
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
