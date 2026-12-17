import { EventEmitter2 } from '@nestjs/event-emitter';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { helpers, inMinutes, useApp } from '../../testing/meeting-harness';
import { MEETING_EVENTS } from './events/meeting.events';

describe('PATCH /meetings/:id and POST /meetings/:id/cancel (integration)', () => {
  const h = useApp();
  const { http, auth, tokenFor, createMeeting } = helpers(h);

  const patch = (token: string, id: string, body: object) =>
    http().patch(`/meetings/${id}`).set(auth(token)).send(body);
  const cancel = (token: string, id: string) =>
    http().post(`/meetings/${id}/cancel`).set(auth(token));
  const row = (id: string) => h.prisma.meeting.findUniqueOrThrow({ where: { id } });
  const inviteesOf = async (id: string) =>
    (
      await h.prisma.meetingParticipant.findMany({
        where: { meetingId: id, role: { not: 'host' } },
        orderBy: { createdAt: 'asc' },
      })
    ).map((p) => p.inviteEmail);

  /** Collects what the meetings module announces. */
  const heard = vi.fn<(name: string, payload: unknown) => void>();
  beforeEach(() => {
    heard.mockReset();
    const bus = h.app.get(EventEmitter2);
    bus.removeAllListeners();
    for (const name of Object.values(MEETING_EVENTS)) {
      bus.on(name, (payload: unknown) => heard(name, payload));
    }
  });

  const later = () => inMinutes(24 * 60).toISOString();

  describe('PATCH', () => {
    it('requires a token', async () => {
      const meeting = await createMeeting();
      await http().patch(`/meetings/${meeting.id}`).send({ title: 'New' }).expect(401);
    });

    it('changes the title without announcing anything', async () => {
      const meeting = await createMeeting();
      const response = await patch(await tokenFor('host', 'host'), meeting.id, {
        title: '  Renamed  ',
      }).expect(200);

      expect(response.body).toMatchObject({
        id: meeting.id,
        title: 'Renamed',
        status: 'scheduled',
      });
      expect((await row(meeting.id)).title).toBe('Renamed');
      expect(heard).not.toHaveBeenCalled();
    });

    it('reschedules and announces the old and new time', async () => {
      const meeting = await createMeeting({ scheduledAt: inMinutes(60).toISOString() });
      const before = await row(meeting.id);
      const when = later();

      const response = await patch(await tokenFor('host', 'host'), meeting.id, {
        scheduledAt: when,
      }).expect(200);

      expect(response.body.scheduledAt).toBe(new Date(when).toISOString());
      expect(heard).toHaveBeenCalledExactlyOnceWith(
        MEETING_EVENTS.rescheduled,
        expect.objectContaining({
          meetingId: meeting.id,
          organizationId: h.orgId(),
          hostId: before.hostId,
          changedById: before.hostId,
          previousScheduledAt: before.scheduledAt?.toISOString(),
          scheduledAt: new Date(when).toISOString(),
        }),
      );
    });

    it('treats the same time as no change', async () => {
      const at = inMinutes(60).toISOString();
      const meeting = await createMeeting({ scheduledAt: at });

      await patch(await tokenFor('host', 'host'), meeting.id, { scheduledAt: at }).expect(200);

      expect(heard).not.toHaveBeenCalled();
    });

    it('adds and removes invitees from the full list, and announces who', async () => {
      const meeting = await createMeeting({ invitees: ['a@example.com', 'b@example.com'] });

      const response = await patch(await tokenFor('host', 'host'), meeting.id, {
        invitees: ['B@example.com', 'c@example.com', 'host@example.com'],
      }).expect(200);

      expect(await inviteesOf(meeting.id)).toEqual(
        expect.arrayContaining(['b@example.com', 'c@example.com']),
      );
      expect(await inviteesOf(meeting.id)).toHaveLength(2);
      expect(response.body.participants.map((p: { email: string }) => p.email).sort()).toEqual([
        'b@example.com',
        'c@example.com',
        'host@example.com',
      ]);
      expect(heard).toHaveBeenCalledExactlyOnceWith(
        MEETING_EVENTS.inviteesChanged,
        expect.objectContaining({
          meetingId: meeting.id,
          added: ['c@example.com'],
          removed: ['a@example.com'],
        }),
      );
    });

    it('is idempotent: sending the same list again changes and announces nothing', async () => {
      const meeting = await createMeeting({ invitees: ['a@example.com'] });
      const host = await tokenFor('host', 'host');
      const body = { invitees: ['a@example.com', 'd@example.com'] };

      await patch(host, meeting.id, body).expect(200);
      heard.mockReset();
      await patch(host, meeting.id, body).expect(200);

      expect(await inviteesOf(meeting.id)).toHaveLength(2);
      expect(heard).not.toHaveBeenCalled();
    });

    it('survives two identical requests at once', async () => {
      const meeting = await createMeeting({ invitees: [] });
      const host = await tokenFor('host', 'host');
      const body = { invitees: ['x@example.com', 'y@example.com'] };

      const results = await Promise.all([
        patch(host, meeting.id, body),
        patch(host, meeting.id, body),
      ]);

      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(await inviteesOf(meeting.id)).toHaveLength(2);
    });

    it('refuses to remove an invitee who is in the room, and changes nothing', async () => {
      const meeting = await createMeeting({ invitees: ['guest@example.com', 'a@example.com'] });
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
        data: { joinedAt: new Date(), lastJoinedAt: new Date() },
      });

      await patch(await tokenFor('host', 'host'), meeting.id, {
        title: 'Should not stick',
        invitees: ['a@example.com'],
      }).expect(409);

      expect(await inviteesOf(meeting.id)).toHaveLength(2);
      expect((await row(meeting.id)).title).toBe('Consultation');
      expect(heard).not.toHaveBeenCalled();
    });

    it('may remove an invitee who has already left', async () => {
      const meeting = await createMeeting({ invitees: ['guest@example.com'] });
      const joined = new Date(Date.now() - 60_000);
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
        data: { joinedAt: joined, lastJoinedAt: joined, leftAt: new Date() },
      });

      await patch(await tokenFor('host', 'host'), meeting.id, { invitees: [] }).expect(200);

      expect(await inviteesOf(meeting.id)).toEqual([]);
    });

    it.each(['live', 'ended', 'cancelled'] as const)(
      'returns 409 for a %s meeting',
      async (status) => {
        const meeting = await createMeeting();
        await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status } });

        await patch(await tokenFor('host', 'host'), meeting.id, { title: 'Nope' }).expect(409);

        expect((await row(meeting.id)).title).toBe('Consultation');
      },
    );

    it.each([
      ['an empty body', {}],
      ['an empty title', { title: ' ' }],
      ['a time without an offset', { scheduledAt: '2027-03-01T09:30:00' }],
      ['a time in the past', { scheduledAt: '2020-01-01T00:00:00Z' }],
      ['an invalid invitee', { invitees: ['not-an-email'] }],
      ['an unknown field', { title: 'x', status: 'ended' }],
    ])('rejects %s', async (_label, body) => {
      const meeting = await createMeeting();
      await patch(await tokenFor('host', 'host'), meeting.id, body).expect(400);
    });

    it('answers 404 to someone who cannot see the meeting, and 403 to an invitee', async () => {
      const meeting = await createMeeting({ invitees: ['guest@example.com'] });

      await patch(await tokenFor('stranger', 'host'), meeting.id, { title: 'x' }).expect(404);
      await patch(await tokenFor('guest', 'participant'), meeting.id, { title: 'x' }).expect(403);
      expect((await row(meeting.id)).title).toBe('Consultation');
    });

    it('answers 404 to a participant-role user who is not invited', async () => {
      const meeting = await createMeeting();
      await patch(await tokenFor('outsider', 'participant'), meeting.id, { title: 'x' }).expect(
        404,
      );
    });

    it('lets an organization admin change a meeting they do not host', async () => {
      const meeting = await createMeeting();

      await patch(await tokenFor('boss', 'org_admin'), meeting.id, { title: 'By admin' }).expect(
        200,
      );

      expect((await row(meeting.id)).title).toBe('By admin');
    });

    it('does not reach a meeting in another organization, even for an admin', async () => {
      const meeting = await createMeeting();
      const other = (await h.prisma.organization.create({ data: { name: 'Other clinic' } })).id;
      const intruder = await tokenFor('intruder', 'org_admin', { orgId: other });

      await patch(intruder, meeting.id, { title: 'Hijacked' }).expect(404);
      await cancel(intruder, meeting.id).expect(404);

      const after = await row(meeting.id);
      expect(after.title).toBe('Consultation');
      expect(after.status).toBe('scheduled');
    });

    it('returns 400 for an id that is not a UUID', async () => {
      await patch(await tokenFor('host', 'host'), 'nope', { title: 'x' }).expect(400);
    });
  });

  describe('POST /cancel', () => {
    it('requires a token', async () => {
      const meeting = await createMeeting();
      await http().post(`/meetings/${meeting.id}/cancel`).expect(401);
    });

    it('cancels a scheduled meeting and announces it once', async () => {
      const meeting = await createMeeting({ scheduledAt: inMinutes(60).toISOString() });
      const before = await row(meeting.id);

      const response = await cancel(await tokenFor('host', 'host'), meeting.id).expect(200);

      expect(response.body).toMatchObject({ id: meeting.id, status: 'cancelled' });
      expect((await row(meeting.id)).status).toBe('cancelled');
      expect(heard).toHaveBeenCalledExactlyOnceWith(
        MEETING_EVENTS.cancelled,
        expect.objectContaining({
          meetingId: meeting.id,
          organizationId: h.orgId(),
          scheduledAt: before.scheduledAt?.toISOString(),
        }),
      );
    });

    it('is safe to repeat and announces only the first time', async () => {
      const meeting = await createMeeting();
      const host = await tokenFor('host', 'host');

      await cancel(host, meeting.id).expect(200);
      await cancel(host, meeting.id).expect(200);
      const results = await Promise.all([cancel(host, meeting.id), cancel(host, meeting.id)]);

      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(heard).toHaveBeenCalledTimes(1);
    });

    it('cancels once when two requests race from a fresh meeting', async () => {
      const meeting = await createMeeting();
      const host = await tokenFor('host', 'host');

      const results = await Promise.all([cancel(host, meeting.id), cancel(host, meeting.id)]);

      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(heard).toHaveBeenCalledTimes(1);
    });

    it.each(['live', 'ended'] as const)('returns 409 for a %s meeting', async (status) => {
      const meeting = await createMeeting();
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status } });

      await cancel(await tokenFor('host', 'host'), meeting.id).expect(409);

      expect((await row(meeting.id)).status).toBe(status);
      expect(heard).not.toHaveBeenCalled();
    });

    it('answers 404 to someone who cannot see the meeting, and 403 to an invitee', async () => {
      const meeting = await createMeeting({ invitees: ['guest@example.com'] });

      await cancel(await tokenFor('stranger', 'host'), meeting.id).expect(404);
      await cancel(await tokenFor('guest', 'participant'), meeting.id).expect(403);
      expect((await row(meeting.id)).status).toBe('scheduled');
    });

    it('lets an organization admin cancel', async () => {
      const meeting = await createMeeting();
      await cancel(await tokenFor('boss', 'org_admin'), meeting.id).expect(200);
      expect((await row(meeting.id)).status).toBe('cancelled');
    });

    it('stops people joining a cancelled meeting', async () => {
      const meeting = await createMeeting();
      await cancel(await tokenFor('host', 'host'), meeting.id).expect(200);

      await http()
        .post(`/meetings/${encodeURIComponent((meeting as { joinCode: string }).joinCode)}/join`)
        .set(auth(await tokenFor('guest', 'participant')))
        .send({})
        .expect(410);
    });
  });

  describe('failure isolation', () => {
    it('still succeeds when a listener throws', async () => {
      const bus = h.app.get(EventEmitter2);
      bus.on(MEETING_EVENTS.cancelled, () => {
        throw new Error('listener broke');
      });
      const meeting = await createMeeting();

      await cancel(await tokenFor('host', 'host'), meeting.id).expect(200);

      expect((await row(meeting.id)).status).toBe('cancelled');
    });
  });
});
