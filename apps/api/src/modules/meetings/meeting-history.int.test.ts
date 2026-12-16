import { beforeEach, describe, expect, it } from 'vitest';

import { helpers, inMinutes, useApp } from '../../testing/meeting-harness';
import { MeetingPresenceService } from './meeting-presence.service';

const at = (iso: string) => new Date(iso);

describe('meeting history (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, createMeeting } = helpers(h);

  const detail = (token: string, id: string) => http().get(`/meetings/${id}`).set(auth(token));
  const past = (token: string, query = '') =>
    http()
      .get(`/meetings?when=past${query.replace('?', '&')}`)
      .set(auth(token));

  let host: string;
  let guest: string;
  beforeEach(async () => {
    host = await tokenFor('host', 'host');
    guest = await tokenFor('guest', 'participant');
  });

  const participant = (meetingId: string, email: string) =>
    h.prisma.meetingParticipant.findFirstOrThrow({ where: { meetingId, inviteEmail: email } });

  /** A meeting that ran from `start` to `end`. */
  async function endedMeeting(title: string, start: string, end: string) {
    const { id } = await createMeeting({ title });
    await h.prisma.meeting.update({
      where: { id },
      data: { status: 'ended', startedAt: at(start), endedAt: at(end) },
    });
    return id;
  }

  describe('times and duration', () => {
    it('are null before the meeting starts', async () => {
      const { id } = await createMeeting();

      expect((await detail(host, id).expect(200)).body).toMatchObject({
        status: 'scheduled',
        startedAt: null,
        endedAt: null,
        durationSeconds: null,
      });
    });

    it('show a start and no end or duration while the meeting is live', async () => {
      const { id } = await createMeeting();
      await h.prisma.meeting.update({
        where: { id },
        data: { status: 'live', startedAt: at('2026-12-16T10:00:00.000Z') },
      });

      expect((await detail(host, id).expect(200)).body).toMatchObject({
        startedAt: '2026-12-16T10:00:00.000Z',
        endedAt: null,
        durationSeconds: null,
      });
    });

    it('give the duration in seconds once the meeting has ended', async () => {
      const id = await endedMeeting(
        'Consult',
        '2026-12-16T10:00:00.000Z',
        '2026-12-16T10:47:30.400Z',
      );

      const body = (await detail(host, id).expect(200)).body;
      expect(body).toMatchObject({
        startedAt: '2026-12-16T10:00:00.000Z',
        endedAt: '2026-12-16T10:47:30.400Z',
        durationSeconds: 2850,
      });
    });

    it('never report a negative duration when events arrived out of order', async () => {
      const id = await endedMeeting('Odd', '2026-12-16T10:00:05.000Z', '2026-12-16T10:00:00.000Z');

      expect((await detail(host, id).expect(200)).body.durationSeconds).toBe(0);
    });

    it('are filled in by LiveKit events through the real handler', async () => {
      const { id } = await createMeeting();
      const presence = h.app.get(MeetingPresenceService);
      await presence.apply({
        type: 'room_started',
        meetingId: id,
        occurredAt: at('2026-12-16T10:00:00.000Z'),
      });
      await presence.apply({
        type: 'room_finished',
        meetingId: id,
        occurredAt: at('2026-12-16T10:30:00.000Z'),
      });

      expect((await detail(host, id).expect(200)).body).toMatchObject({
        status: 'ended',
        durationSeconds: 1800,
      });
    });
  });

  describe('attendance', () => {
    it('lists names and join and leave times for the host', async () => {
      const id = await endedMeeting(
        'Consult',
        '2026-12-16T10:00:00.000Z',
        '2026-12-16T11:00:00.000Z',
      );
      const guestRow = await participant(id, 'guest@example.com');
      const guestUser = await h.prisma.user.findFirstOrThrow({
        where: { email: 'guest@example.com' },
      });
      await h.prisma.meetingParticipant.update({
        where: { id: guestRow.id },
        data: {
          userId: guestUser.id,
          joinedAt: at('2026-12-16T10:02:00.000Z'),
          lastJoinedAt: at('2026-12-16T10:02:00.000Z'),
          leftAt: at('2026-12-16T10:40:00.000Z'),
        },
      });

      const { participants } = (await detail(host, id).expect(200)).body;
      expect(participants).toContainEqual({
        id: guestRow.id,
        email: 'guest@example.com',
        role: 'participant',
        name: 'guest',
        joinedAt: '2026-12-16T10:02:00.000Z',
        leftAt: '2026-12-16T10:40:00.000Z',
      });
    });

    it('shows invitees who never came, or have not signed in to the meeting yet, with null times and name', async () => {
      const { id } = await createMeeting({ invitees: ['guest@example.com', 'new@example.com'] });

      const { participants } = (await detail(host, id).expect(200)).body;
      expect(participants).toContainEqual(
        expect.objectContaining({
          email: 'new@example.com',
          name: null,
          joinedAt: null,
          leftAt: null,
        }),
      );
      expect(participants).toContainEqual(
        expect.objectContaining({
          email: 'guest@example.com',
          name: null,
          joinedAt: null,
          leftAt: null,
        }),
      );
    });

    it('has no leave time for someone in the room now', async () => {
      const { id } = await createMeeting();
      await h.prisma.meeting.update({ where: { id }, data: { status: 'live' } });
      const row = await participant(id, 'guest@example.com');
      await h.prisma.meetingParticipant.update({
        where: { id: row.id },
        data: { joinedAt: inMinutes(-10), lastJoinedAt: inMinutes(-10) },
      });

      const entry = (await detail(host, id).expect(200)).body.participants.find(
        (p: { email: string }) => p.email === 'guest@example.com',
      );
      expect(entry.joinedAt).not.toBeNull();
      expect(entry.leftAt).toBeNull();
    });

    it('treats a person who left and came back as in the room, whatever order events arrived', async () => {
      const { id } = await createMeeting();
      await h.prisma.meeting.update({ where: { id }, data: { status: 'live' } });
      const row = await participant(id, 'guest@example.com');
      await h.prisma.meetingParticipant.update({
        where: { id: row.id },
        data: {
          joinedAt: at('2026-12-16T10:00:00.000Z'),
          leftAt: at('2026-12-16T10:10:00.000Z'),
          lastJoinedAt: at('2026-12-16T10:15:00.000Z'),
        },
      });

      const entry = (await detail(host, id).expect(200)).body.participants.find(
        (p: { email: string }) => p.email === 'guest@example.com',
      );
      expect(entry.leftAt).toBeNull();
    });

    it('gives someone with no leave event the meeting end time once it has ended', async () => {
      const id = await endedMeeting(
        'Dropped',
        '2026-12-16T10:00:00.000Z',
        '2026-12-16T11:00:00.000Z',
      );
      const row = await participant(id, 'guest@example.com');
      await h.prisma.meetingParticipant.update({
        where: { id: row.id },
        data: {
          joinedAt: at('2026-12-16T10:05:00.000Z'),
          lastJoinedAt: at('2026-12-16T10:05:00.000Z'),
        },
      });

      const entry = (await detail(host, id).expect(200)).body.participants.find(
        (p: { email: string }) => p.email === 'guest@example.com',
      );
      expect(entry.leftAt).toBe('2026-12-16T11:00:00.000Z');
    });

    it('lets an invitee see the times of their own attendance but not of anyone else', async () => {
      const id = await endedMeeting(
        'Private',
        '2026-12-16T10:00:00.000Z',
        '2026-12-16T11:00:00.000Z',
      );
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: id },
        data: { joinedAt: at('2026-12-16T10:01:00.000Z'), leftAt: at('2026-12-16T10:50:00.000Z') },
      });

      const body = (await detail(guest, id).expect(200)).body;
      expect(body.participants).toHaveLength(1);
      expect(body.participants[0]).toMatchObject({
        email: 'guest@example.com',
        joinedAt: '2026-12-16T10:01:00.000Z',
      });
      expect(JSON.stringify(body)).not.toContain('host@example.com');
      expect(body.durationSeconds).toBe(3600);
    });
  });

  describe('the history index', () => {
    it('is what the planner uses to order a tenant history by start time', async () => {
      const plan = await h.prisma.$transaction(async (tx) => {
        // A near empty table would be scanned either way. Forbid that, to prove the index fits the ordering.
        await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
        return tx.$queryRaw<{ 'QUERY PLAN': string }[]>`
          EXPLAIN SELECT id FROM meetings WHERE organization_id = ${h.orgId()}::uuid
          ORDER BY COALESCE(scheduled_at, created_at) DESC, id DESC LIMIT 51`;
      });

      expect(plan.map((row) => row['QUERY PLAN']).join('\n')).toContain(
        'meetings_org_start_time_idx',
      );
    });
  });

  describe('GET /meetings?when=past', () => {
    it('returns finished meetings newest first with their times, duration and attendance', async () => {
      await endedMeeting('Older', '2026-12-10T10:00:00.000Z', '2026-12-10T10:20:00.000Z');
      await endedMeeting('Newer', '2026-12-12T10:00:00.000Z', '2026-12-12T10:45:00.000Z');
      await createMeeting({ title: 'Still to come', scheduledAt: inMinutes(60).toISOString() });

      const { items } = (await past(host).expect(200)).body;

      expect(items.map((m: { title: string }) => m.title)).toEqual(['Newer', 'Older']);
      expect(items[0]).toMatchObject({ durationSeconds: 2700, status: 'ended' });
      expect(items[0].participants.length).toBeGreaterThan(0);
    });

    it('shows an invitee only the meetings they were part of', async () => {
      await endedMeeting('Mine too', '2026-12-10T10:00:00.000Z', '2026-12-10T10:20:00.000Z');
      await h.prisma.meeting.create({
        data: {
          organizationId: h.orgId(),
          hostId: (await h.prisma.user.findFirstOrThrow({ where: { email: 'host@example.com' } }))
            .id,
          title: 'Not invited',
          joinCode: 'zzzz-zzzz-zzzz-zzzz',
          status: 'ended',
          startedAt: at('2026-12-11T10:00:00.000Z'),
          endedAt: at('2026-12-11T10:30:00.000Z'),
        },
      });

      const { items } = (await past(guest).expect(200)).body;
      expect(items.map((m: { title: string }) => m.title)).toEqual(['Mine too']);
    });

    it('never shows another organization the history', async () => {
      await endedMeeting('Ours', '2026-12-10T10:00:00.000Z', '2026-12-10T10:20:00.000Z');
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      const outsider = await tokenFor('outsider', 'host', { orgId: other.id });

      expect((await past(outsider).expect(200)).body.items).toEqual([]);
    });

    it('does not show an organization admin meetings they are not part of', async () => {
      await endedMeeting('Confidential', '2026-12-10T10:00:00.000Z', '2026-12-10T10:20:00.000Z');

      expect((await past(await tokenFor('boss', 'org_admin')).expect(200)).body.items).toEqual([]);
    });

    it('pages through the history without repeats or gaps', async () => {
      for (let day = 1; day <= 5; day += 1) {
        await endedMeeting(
          `Day ${day}`,
          `2026-12-0${day}T10:00:00.000Z`,
          `2026-12-0${day}T10:30:00.000Z`,
        );
      }

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const body = (await past(host, query).expect(200)).body;
        seen.push(...body.items.map((m: { title: string }) => m.title));
        cursor = body.nextCursor;
      } while (cursor);

      expect(seen).toEqual(['Day 5', 'Day 4', 'Day 3', 'Day 2', 'Day 1']);
    });
  });
});
