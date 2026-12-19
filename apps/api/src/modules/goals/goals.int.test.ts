import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

const GUEST_EMAIL = 'guest@example.com';

describe('goal tracker (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, hostToken, guestToken, createMeeting } = helpers(h);

  /** The invitee row id of someone invited by email, as the host sees it in the meeting. */
  const inviteeRow = async (meetingId: string, email = GUEST_EMAIL) =>
    (
      await h.prisma.meetingParticipant.findFirstOrThrow({
        where: { meetingId, inviteEmail: email },
      })
    ).id;
  const create = (token: string, meetingId: string, body: object) =>
    http().post(`/meetings/${meetingId}/goals`).set(auth(token)).send(body);
  const list = (token: string, query = '') => http().get(`/goals${query}`).set(auth(token));
  const change = (token: string, goalId: string, body: object) =>
    http().patch(`/goals/${goalId}`).set(auth(token)).send(body);

  /** A meeting with one goal set by the host for the invitee. */
  async function meetingWithGoal(title = 'Walk 20 minutes a day') {
    const meeting = await createMeeting();
    const host = await hostToken();
    const guest = await guestToken();
    const participantId = await inviteeRow(meeting.id);
    const goal = (await create(host, meeting.id, { participantId, title }).expect(201)).body;
    return { meeting, host, guest, participantId, goal };
  }

  it('requires a token', async () => {
    const { meeting, goal } = await meetingWithGoal();

    await http().post(`/meetings/${meeting.id}/goals`).send({}).expect(401);
    await http().get('/goals').expect(401);
    await http().patch(`/goals/${goal.id}`).send({ status: 'done' }).expect(401);
  });

  describe('creating', () => {
    it('lets the host set a goal for an invitee who has an account', async () => {
      const { meeting, goal } = await meetingWithGoal('  Sleep before midnight  ');

      expect(goal).toMatchObject({
        title: 'Sleep before midnight',
        status: 'not_started',
        createdByName: 'host',
        participantName: 'guest',
        meeting: { id: meeting.id, title: 'Consultation' },
      });
      expect(await h.prisma.goal.count()).toBe(1);
      const saved = await h.prisma.goal.findFirstOrThrow();
      expect(saved).toMatchObject({
        organizationId: h.orgId(),
        meetingId: meeting.id,
        createdById: goal.createdById,
        participantUserId: goal.participantUserId,
      });
    });

    it('refuses the participant with 403', async () => {
      const { meeting, guest, participantId } = await meetingWithGoal();

      await create(guest, meeting.id, { participantId, title: 'My own goal' }).expect(403);
      expect(await h.prisma.goal.count()).toBe(1);
    });

    it('hides the meeting from someone who is not part of it with 404', async () => {
      const { meeting, participantId } = await meetingWithGoal();
      const stranger = await tokenFor('stranger', 'host');

      await create(stranger, meeting.id, { participantId, title: 'x' }).expect(404);
    });

    it('hides the meeting from a host of another organization with 404', async () => {
      const { meeting, participantId } = await meetingWithGoal();
      const other = await h.prisma.organization.create({ data: { name: 'Other clinic' } });
      const outsider = await tokenFor('outsider', 'host', { orgId: other.id });

      await create(outsider, meeting.id, { participantId, title: 'x' }).expect(404);
      expect(await h.prisma.goal.count()).toBe(1);
    });

    it('answers 404 for an invitee row of another meeting', async () => {
      const first = await createMeeting();
      const second = await createMeeting();
      const host = await hostToken();
      await guestToken();

      await create(host, first.id, {
        participantId: await inviteeRow(second.id),
        title: 'x',
      }).expect(404);
    });

    it('answers 409 for an invitee with no account yet', async () => {
      const meeting = await createMeeting({ invitees: ['nobody@example.com'] });
      const host = await hostToken();

      await create(host, meeting.id, {
        participantId: await inviteeRow(meeting.id, 'nobody@example.com'),
        title: 'x',
      }).expect(409);
      expect(await h.prisma.goal.count()).toBe(0);
    });

    it('answers 410 for a cancelled meeting', async () => {
      const { meeting, host, participantId } = await meetingWithGoal();
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });

      await create(host, meeting.id, { participantId, title: 'x' }).expect(410);
    });

    it('rejects a missing, blank, too long or malformed title and a malformed participant', async () => {
      const { meeting, host, participantId } = await meetingWithGoal();

      await create(host, meeting.id, { participantId }).expect(400);
      await create(host, meeting.id, { participantId, title: '   ' }).expect(400);
      await create(host, meeting.id, { participantId, title: 'a'.repeat(201) }).expect(400);
      await create(host, meeting.id, { participantId, title: 'bad\u0000title' }).expect(400);
      await create(host, meeting.id, { participantId: 'nope', title: 'x' }).expect(400);
      await create(host, meeting.id, { participantId, title: 'x', extra: 1 }).expect(400);
      expect(await h.prisma.goal.count()).toBe(1);
    });

    it('keeps the database limits as a second line of defence', async () => {
      const { meeting, goal } = await meetingWithGoal();
      const base = {
        organizationId: h.orgId(),
        meetingId: meeting.id,
        createdById: goal.createdById,
        participantUserId: goal.participantUserId,
      };

      await expect(h.prisma.goal.create({ data: { ...base, title: '' } })).rejects.toThrow();
      await expect(
        h.prisma.goal.create({ data: { ...base, title: 'x'.repeat(201) } }),
      ).rejects.toThrow();
      await expect(
        h.prisma.goal.create({
          data: { ...base, participantUserId: goal.createdById, title: 'for myself' },
        }),
      ).rejects.toThrow();
    });

    it('gives a guest who joined by invite link no goals', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      const link = await http()
        .post(`/meetings/${meeting.id}/guest-invites`)
        .set(auth(host))
        .send({ email: GUEST_EMAIL })
        .expect(200);
      const joined = await http()
        .post('/meetings/join/guest')
        .send({ token: link.body.token, name: 'Priya' })
        .expect(200);
      const credential = joined.body.guestToken as string;

      await list(credential).expect(401);
      await create(credential, meeting.id, {
        participantId: await inviteeRow(meeting.id),
        title: 'x',
      }).expect(401);
    });
  });

  describe('listing', () => {
    it('shows the participant the goals set for them, with the meeting each came from', async () => {
      const { meeting, guest, goal } = await meetingWithGoal();

      const response = await list(guest).expect(200);

      expect(response.body).toEqual({ items: [goal], nextCursor: null });
      expect(response.body.items[0].meeting.id).toBe(meeting.id);
    });

    it('shows the host the goals they set for one person, and none set for the host', async () => {
      const { host, participantId, goal } = await meetingWithGoal();

      const forPerson = await list(host, `?participantId=${participantId}`).expect(200);
      const forHost = await list(host).expect(200);

      expect(forPerson.body.items).toEqual([goal]);
      expect(forHost.body.items).toEqual([]);
    });

    it('carries a goal over to later sessions, newest first', async () => {
      const first = await meetingWithGoal('First session goal');
      const second = await createMeeting({ title: 'Follow-up' });
      const secondGoal = (
        await create(first.host, second.id, {
          participantId: await inviteeRow(second.id),
          title: 'Second session goal',
        }).expect(201)
      ).body;
      await h.prisma.goal.update({
        where: { id: first.goal.id },
        data: { createdAt: new Date(Date.now() - 86_400_000) },
      });

      // The host can ask with the invitee row of either meeting: it is the same person.
      const viaFirst = await list(first.host, `?participantId=${first.participantId}`).expect(200);
      const viaSecond = await list(
        first.host,
        `?participantId=${await inviteeRow(second.id)}`,
      ).expect(200);
      const forGuest = await list(first.guest).expect(200);

      for (const response of [viaFirst, viaSecond, forGuest]) {
        expect(response.body.items.map((g: { id: string }) => g.id)).toEqual([
          secondGoal.id,
          first.goal.id,
        ]);
      }
      expect(
        forGuest.body.items.map((g: { meeting: { title: string } }) => g.meeting.title),
      ).toEqual(['Follow-up', 'Consultation']);
    });

    it('pages with a cursor and refuses a bad one', async () => {
      const { meeting, guest, host, goal } = await meetingWithGoal('goal 1');
      for (const [index, title] of ['goal 2', 'goal 3'].entries()) {
        await h.prisma.goal.create({
          data: {
            organizationId: h.orgId(),
            meetingId: meeting.id,
            createdById: goal.createdById,
            participantUserId: goal.participantUserId,
            title,
            createdAt: new Date(Date.now() + (index + 1) * 1000),
          },
        });
      }

      const page1 = await list(guest, '?limit=2').expect(200);
      expect(page1.body.items.map((g: { title: string }) => g.title)).toEqual(['goal 3', 'goal 2']);
      expect(page1.body.nextCursor).toEqual(expect.any(String));

      const page2 = await list(guest, `?limit=2&cursor=${page1.body.nextCursor}`).expect(200);
      expect(page2.body.items.map((g: { title: string }) => g.title)).toEqual(['goal 1']);
      expect(page2.body.nextCursor).toBeNull();

      await list(guest, '?cursor=garbage').expect(400);
      await list(host, '?limit=0').expect(400);
    });
  });

  describe('privacy and tenants', () => {
    it('shows a goal only to the host who set it and the participant it is for', async () => {
      const { meeting, goal, participantId } = await meetingWithGoal();
      const otherHost = await tokenFor('host2', 'host');
      const otherInvitee = await tokenFor('third', 'participant');

      // Another host of the same organization cannot even resolve the invitee row.
      await list(otherHost, `?participantId=${participantId}`).expect(404);
      await change(otherHost, goal.id, { status: 'done' }).expect(404);
      expect((await list(otherHost).expect(200)).body.items).toEqual([]);
      expect((await list(otherInvitee).expect(200)).body.items).toEqual([]);
      await change(otherInvitee, goal.id, { status: 'done' }).expect(404);
      expect(await h.prisma.goal.count({ where: { meetingId: meeting.id, status: 'done' } })).toBe(
        0,
      );
    });

    it('does not let a host of another organization see or change a goal', async () => {
      const { goal, participantId } = await meetingWithGoal();
      const other = await h.prisma.organization.create({ data: { name: 'Other clinic' } });
      const outsider = await tokenFor('outsider', 'host', { orgId: other.id });

      await list(outsider, `?participantId=${participantId}`).expect(404);
      await change(outsider, goal.id, { title: 'x' }).expect(404);
      expect((await list(outsider).expect(200)).body.items).toEqual([]);
    });

    it('does not let the participant use an invitee row id to read goals', async () => {
      const { guest, participantId } = await meetingWithGoal();

      await list(guest, `?participantId=${participantId}`).expect(404);
    });
  });

  describe('changing', () => {
    it('lets the host change the title and the status', async () => {
      const { host, goal } = await meetingWithGoal();

      const response = await change(host, goal.id, {
        title: 'Walk 30 minutes a day',
        status: 'in_progress',
      }).expect(200);

      expect(response.body).toMatchObject({
        id: goal.id,
        title: 'Walk 30 minutes a day',
        status: 'in_progress',
      });
    });

    it('lets the participant change only the status', async () => {
      const { guest, goal } = await meetingWithGoal();

      const done = await change(guest, goal.id, { status: 'done' }).expect(200);
      expect(done.body).toMatchObject({ title: goal.title, status: 'done' });

      await change(guest, goal.id, { title: 'Easier goal' }).expect(403);
      await change(guest, goal.id, { title: 'Easier goal', status: 'not_started' }).expect(403);
      const saved = await h.prisma.goal.findFirstOrThrow();
      expect(saved).toMatchObject({ title: goal.title, status: 'done' });
    });

    it('rejects an empty change, an unknown status and unknown fields', async () => {
      const { host, goal } = await meetingWithGoal();

      await change(host, goal.id, {}).expect(400);
      await change(host, goal.id, { status: 'finished' }).expect(400);
      await change(host, goal.id, { title: '' }).expect(400);
      await change(host, goal.id, { participantUserId: goal.createdById }).expect(400);
      await change(host, 'not-a-uuid', { status: 'done' }).expect(400);
    });

    it('does nothing, and says nothing, when the change is already true', async () => {
      const { host, goal } = await meetingWithGoal();
      const before = await h.prisma.goal.findFirstOrThrow();

      const response = await change(host, goal.id, { status: 'not_started' }).expect(200);

      expect(response.body).toEqual(goal);
      expect((await h.prisma.goal.findFirstOrThrow()).updatedAt).toEqual(before.updatedAt);
    });

    it('keeps working after the meeting has ended or was cancelled', async () => {
      const { meeting, guest, goal } = await meetingWithGoal();
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });

      await change(guest, goal.id, { status: 'done' }).expect(200);
    });
  });
});
