import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe('GET /meetings?from=&to= (integration)', () => {
  const h = useApp();
  const { http, auth, tokenFor, createMeeting } = helpers(h);

  /** A whole hour about ten days from now, so every time below is in the future the API allows. */
  const base = Math.ceil((Date.now() + 10 * DAY) / HOUR) * HOUR;
  const at = (offsetMs: number) => new Date(base + offsetMs).toISOString();

  const list = (token: string, query: string) => http().get(`/meetings?${query}`).set(auth(token));
  const range = (token: string, from: number, to: number, extra = '') =>
    list(token, `from=${encodeURIComponent(at(from))}&to=${encodeURIComponent(at(to))}${extra}`);
  const titles = (body: { items: { title: string }[] }) => body.items.map((m) => m.title);

  it('lists the meetings starting in the range, in time order, with the end excluded', async () => {
    const host = await tokenFor('host', 'host');
    await createMeeting({ title: 'Before', scheduledAt: at(-HOUR) });
    await createMeeting({ title: 'Third', scheduledAt: at(2 * DAY) });
    await createMeeting({ title: 'First at the start', scheduledAt: at(0) });
    await createMeeting({ title: 'Second', scheduledAt: at(DAY) });
    await createMeeting({ title: 'At the end', scheduledAt: at(3 * DAY) });
    await createMeeting({ title: 'After', scheduledAt: at(4 * DAY) });

    const response = await range(host, 0, 3 * DAY).expect(200);

    expect(titles(response.body)).toEqual(['First at the start', 'Second', 'Third']);
    expect(response.body.nextCursor).toBeNull();
  });

  it('counts an instant meeting by when it was created', async () => {
    const host = await tokenFor('host', 'host');
    await createMeeting({ title: 'Instant' });
    const now = Date.now();

    const inside = await list(
      host,
      `from=${encodeURIComponent(new Date(now - HOUR).toISOString())}&to=${encodeURIComponent(new Date(now + HOUR).toISOString())}`,
    ).expect(200);
    const outside = await list(
      host,
      `from=${encodeURIComponent(new Date(now + HOUR).toISOString())}`,
    ).expect(200);

    expect(titles(inside.body)).toEqual(['Instant']);
    expect(outside.body.items).toEqual([]);
  });

  it('accepts only from, or only to', async () => {
    const host = await tokenFor('host', 'host');
    await createMeeting({ title: 'Early', scheduledAt: at(0) });
    await createMeeting({ title: 'Late', scheduledAt: at(5 * DAY) });

    const fromOnly = await list(host, `from=${encodeURIComponent(at(DAY))}`).expect(200);
    const toOnly = await list(
      host,
      `from=${encodeURIComponent(at(-HOUR))}&to=${encodeURIComponent(at(DAY))}`,
    ).expect(200);

    expect(titles(fromOnly.body)).toEqual(['Late']);
    expect(titles(toOnly.body)).toEqual(['Early']);
  });

  it('pages through a range with the cursor, without skipping or repeating', async () => {
    const host = await tokenFor('host', 'host');
    for (let day = 0; day < 5; day += 1) {
      await createMeeting({ title: `Day ${day}`, scheduledAt: at(day * DAY) });
    }

    const first = await range(host, 0, 10 * DAY, '&limit=2').expect(200);
    const second = await range(
      host,
      0,
      10 * DAY,
      `&limit=2&cursor=${first.body.nextCursor}`,
    ).expect(200);
    const third = await range(
      host,
      0,
      10 * DAY,
      `&limit=2&cursor=${second.body.nextCursor}`,
    ).expect(200);

    expect(titles(first.body)).toEqual(['Day 0', 'Day 1']);
    expect(titles(second.body)).toEqual(['Day 2', 'Day 3']);
    expect(titles(third.body)).toEqual(['Day 4']);
    expect(third.body.nextCursor).toBeNull();
  });

  it('combines with when', async () => {
    const host = await tokenFor('host', 'host');
    await createMeeting({ title: 'Open', scheduledAt: at(0) });
    const cancelled = await createMeeting({ title: 'Cancelled', scheduledAt: at(HOUR) });
    await h.prisma.meeting.update({ where: { id: cancelled.id }, data: { status: 'cancelled' } });

    const upcoming = await range(host, 0, DAY, '&when=upcoming').expect(200);
    const past = await range(host, 0, DAY, '&when=past').expect(200);

    expect(titles(upcoming.body)).toEqual(['Open']);
    // Cancelled is not upcoming, so it belongs to past.
    expect(titles(past.body)).toEqual(['Cancelled']);
  });

  it('lists cancelled meetings too, so the caller can decide how to show them', async () => {
    const host = await tokenFor('host', 'host');
    const meeting = await createMeeting({ title: 'Cancelled', scheduledAt: at(0) });
    await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });

    const response = await range(host, 0, DAY).expect(200);

    expect(response.body.items).toEqual([
      expect.objectContaining({ title: 'Cancelled', status: 'cancelled' }),
    ]);
  });

  it('shows an invitee their meeting, and a stranger nothing', async () => {
    await createMeeting({ title: 'Private', scheduledAt: at(0), invitees: ['guest@example.com'] });

    const guest = await range(await tokenFor('guest', 'participant'), 0, DAY).expect(200);
    const stranger = await range(await tokenFor('stranger', 'host'), 0, DAY).expect(200);

    expect(titles(guest.body)).toEqual(['Private']);
    expect(stranger.body.items).toEqual([]);
  });

  it('does not show another organization’s meetings', async () => {
    await createMeeting({ title: 'Ours', scheduledAt: at(0) });
    const other = (await h.prisma.organization.create({ data: { name: 'Other clinic' } })).id;
    const outsider = await tokenFor('outsider', 'org_admin', { orgId: other });

    const response = await range(outsider, 0, DAY).expect(200);

    expect(response.body.items).toEqual([]);
  });

  it('leaves the existing filters as they were: past is still latest first', async () => {
    const host = await tokenFor('host', 'host');
    for (const [title, days] of [
      ['Older', 1],
      ['Newer', 2],
    ] as const) {
      const meeting = await createMeeting({ title, scheduledAt: at(days * DAY) });
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'ended' } });
    }

    const response = await list(host, 'when=past').expect(200);

    expect(titles(response.body)).toEqual(['Newer', 'Older']);
  });

  it.each([
    ['a time without an offset', '2027-03-01T00:00:00', '2027-03-02T00:00:00Z'],
    ['an invalid time', 'tomorrow', '2027-03-02T00:00:00Z'],
    ['an end before the start', '2027-03-02T00:00:00Z', '2027-03-01T00:00:00Z'],
    ['an empty range', '2027-03-01T00:00:00Z', '2027-03-01T00:00:00Z'],
    ['a range over 93 days', '2027-01-01T00:00:00Z', '2027-06-01T00:00:00Z'],
  ])('rejects %s', async (_label, from, to) => {
    const host = await tokenFor('host', 'host');

    await list(host, `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).expect(400);
  });

  it('accepts a month view: 42 days with an offset', async () => {
    const host = await tokenFor('host', 'host');

    await list(
      host,
      `from=${encodeURIComponent('2027-02-22T00:00:00+05:30')}&to=${encodeURIComponent('2027-04-05T00:00:00+05:30')}`,
    ).expect(200);
  });
});
