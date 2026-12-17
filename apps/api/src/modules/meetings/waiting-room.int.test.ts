import { afterAll, describe, expect, it, vi } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';
import { WaitingRoomService } from './waiting-room.service';

// Runs before the imports below load the config, which reads the environment once.
vi.hoisted(() => {
  process.env.FEATURE_WAITING_ROOM = 'true';
});
afterAll(() => {
  delete process.env.FEATURE_WAITING_ROOM;
});

const GUEST_EMAIL = 'guest@example.com';

describe('the waiting room: host endpoints (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, hostToken, guestToken, createMeeting, join } = helpers(h);

  const list = (token: string, id: string) =>
    http().get(`/meetings/${id}/waiting`).set(auth(token));
  const admit = (token: string, id: string, participantId: string) =>
    http().post(`/meetings/${id}/waiting/${participantId}/admit`).set(auth(token));
  const deny = (token: string, id: string, participantId: string) =>
    http().post(`/meetings/${id}/waiting/${participantId}/deny`).set(auth(token));
  const entry = (meetingId: string, email = GUEST_EMAIL) =>
    h.prisma.meetingParticipant.findFirstOrThrow({ where: { meetingId, inviteEmail: email } });

  /** A meeting with the waiting room on, and its invitee waiting. */
  async function waiting() {
    const meeting = await createMeeting({ waitingRoomEnabled: true });
    const host = await hostToken();
    const invitee = await guestToken();
    await join(invitee, meeting.joinCode).expect(403);
    return { meeting, host, invitee, participantId: (await entry(meeting.id)).id };
  }

  describe('the switch', () => {
    it('is off unless the host asks for it', async () => {
      const off = await createMeeting();
      const on = await createMeeting({ waitingRoomEnabled: true });

      const detail = (id: string) =>
        http()
          .get(`/meetings/${id}`)
          .set(auth(token))
          .then((r) => r.body.waitingRoomEnabled);
      const token = await hostToken();
      expect(await detail(off.id)).toBe(false);
      expect(await detail(on.id)).toBe(true);
    });

    it('can be changed while the meeting has not started, and admits whoever waits when switched off', async () => {
      const { meeting, host, invitee, participantId } = await waiting();

      const response = await http()
        .patch(`/meetings/${meeting.id}`)
        .set(auth(host))
        .send({ waitingRoomEnabled: false })
        .expect(200);

      expect(response.body.waitingRoomEnabled).toBe(false);
      expect((await entry(meeting.id)).admissionStatus).toBe('admitted');
      expect((await list(host, meeting.id).expect(200)).body.items).toEqual([]);
      await join(invitee, meeting.joinCode).expect(200);
      expect(participantId).toBeTruthy();
    });

    it('is a valid change on its own, and must be a boolean', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();

      await http()
        .patch(`/meetings/${meeting.id}`)
        .set(auth(host))
        .send({ waitingRoomEnabled: 'yes' })
        .expect(400);
      await http().patch(`/meetings/${meeting.id}`).set(auth(host)).send({}).expect(400);
      await http()
        .patch(`/meetings/${meeting.id}`)
        .set(auth(host))
        .send({ waitingRoomEnabled: true })
        .expect(200);
    });
  });

  describe('GET /meetings/:id/waiting', () => {
    it('lists who is waiting, oldest first, with the name and no email', async () => {
      const meeting = await createMeeting({
        waitingRoomEnabled: true,
        invitees: [GUEST_EMAIL, 'second@example.com'],
      });
      const host = await hostToken();
      await join(await guestToken(), meeting.joinCode).expect(403);
      await join(await tokenFor('second', 'participant'), meeting.joinCode).expect(403);

      const { body } = await list(host, meeting.id).expect(200);

      expect(body.items.map((i: { name: string }) => i.name)).toEqual(['guest', 'second']);
      expect(body.items[0]).toEqual({
        participantId: (await entry(meeting.id)).id,
        name: 'guest',
        guest: false,
        waitingSince: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
      expect(JSON.stringify(body)).not.toContain('@');
    });

    it('is empty when nobody waits, and does not list the host or admitted people', async () => {
      const { meeting, host, participantId } = await waiting();
      await admit(host, meeting.id, participantId).expect(204);

      expect((await list(host, meeting.id).expect(200)).body.items).toEqual([]);
    });

    it('is for the host only: an invitee gets 403, anyone else the 404 of a meeting that is not there', async () => {
      const { meeting, invitee } = await waiting();

      await list(invitee, meeting.id).expect(403);
      await list(await tokenFor('stranger', 'participant'), meeting.id).expect(404);
      const otherOrg = (await h.prisma.organization.create({ data: { name: 'Other' } })).id;
      await list(await tokenFor('outsider', 'host', { orgId: otherOrg }), meeting.id).expect(404);
      await http().get(`/meetings/${meeting.id}/waiting`).expect(401);
      await list(await hostToken(), 'not-a-uuid').expect(400);
    });
  });

  describe('admit', () => {
    it('lets the invitee join with a normal token, and repeating it changes nothing', async () => {
      const { meeting, host, invitee, participantId } = await waiting();

      await admit(host, meeting.id, participantId).expect(204);
      await admit(host, meeting.id, participantId).expect(204);

      expect((await entry(meeting.id)).admissionStatus).toBe('admitted');
      const joined = await join(invitee, meeting.joinCode).expect(200);
      expect(joined.body).toMatchObject({ role: 'participant', meetingId: meeting.id });
      expect(joined.body.token).toEqual(expect.any(String));
    });

    it('reverses a denial', async () => {
      const { meeting, host, invitee, participantId } = await waiting();
      await deny(host, meeting.id, participantId).expect(204);
      await join(invitee, meeting.joinCode).expect(403);

      await admit(host, meeting.id, participantId).expect(204);

      await join(invitee, meeting.joinCode).expect(200);
    });

    it.each([
      ['an invitee', async () => guestToken(), 403],
      ['someone who is not invited', async () => tokenFor('stranger', 'participant'), 404],
    ])('is refused for %s', async (_label, who, status) => {
      const { meeting, participantId } = await waiting();

      await admit(await who(), meeting.id, participantId).expect(status);
      expect((await entry(meeting.id)).admissionStatus).toBe('waiting');
    });

    it('is not for the host’s own row, someone else’s meeting or an unknown id', async () => {
      const { meeting, host } = await waiting();
      const hostRow = await h.prisma.meetingParticipant.findFirstOrThrow({
        where: { meetingId: meeting.id, role: 'host' },
      });
      const other = await createMeeting({ waitingRoomEnabled: true });
      const otherRow = await entry(other.id);

      await admit(host, meeting.id, hostRow.id).expect(404);
      await admit(host, meeting.id, otherRow.id).expect(404);
      await admit(host, meeting.id, '0192a1b2-0000-7000-8000-000000000000').expect(404);
      await admit(host, meeting.id, 'nope').expect(400);
    });

    it.each(['cancelled', 'ended'] as const)(
      'is refused once the meeting is %s',
      async (status) => {
        const { meeting, host, participantId } = await waiting();
        await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status } });

        await admit(host, meeting.id, participantId).expect(409);
      },
    );
  });

  describe('deny', () => {
    it('refuses the invitee with the usual 403, and repeating it changes nothing', async () => {
      const { meeting, host, invitee, participantId } = await waiting();

      await deny(host, meeting.id, participantId).expect(204);
      await deny(host, meeting.id, participantId).expect(204);

      expect((await entry(meeting.id)).admissionStatus).toBe('denied');
      const refused = await join(invitee, meeting.joinCode).expect(403);
      expect(refused.body.message).toBe('The host did not admit you to this meeting');
      expect((await list(host, meeting.id).expect(200)).body.items).toEqual([]);
    });

    it('cannot remove someone who was already admitted', async () => {
      const { meeting, host, participantId } = await waiting();
      await admit(host, meeting.id, participantId).expect(204);

      await deny(host, meeting.id, participantId).expect(409);
      expect((await entry(meeting.id)).admissionStatus).toBe('admitted');
    });

    it('is for the host only', async () => {
      const { meeting, invitee, participantId } = await waiting();

      await deny(invitee, meeting.id, participantId).expect(403);
      await deny(await tokenFor('stranger', 'participant'), meeting.id, participantId).expect(404);
    });
  });

  describe('someone who leaves', () => {
    it('is off the list and can wait again later', async () => {
      const { meeting, host, invitee, participantId } = await waiting();

      await h.app.get(WaitingRoomService).leave(participantId);

      expect((await list(host, meeting.id).expect(200)).body.items).toEqual([]);
      expect((await entry(meeting.id)).admissionStatus).toBeNull();
      await join(invitee, meeting.joinCode).expect(403);
      expect((await list(host, meeting.id).expect(200)).body.items).toHaveLength(1);
    });

    it('does not undo a decision the host made first', async () => {
      const { meeting, host, participantId } = await waiting();
      await admit(host, meeting.id, participantId).expect(204);

      await h.app.get(WaitingRoomService).leave(participantId);

      expect((await entry(meeting.id)).admissionStatus).toBe('admitted');
    });
  });

  describe('a guest with a link', () => {
    async function guestWaiting() {
      const meeting = await createMeeting({ waitingRoomEnabled: true });
      const host = await hostToken();
      const link = await http()
        .post(`/meetings/${meeting.id}/guest-invites`)
        .set(auth(host))
        .send({ email: GUEST_EMAIL })
        .expect(200);
      const joinAsGuest = () =>
        http().post('/meetings/join/guest').send({ token: link.body.token, name: 'Priya' });
      const first = await joinAsGuest().expect(202);
      return { meeting, host, joinAsGuest, first };
    }

    it('waits with a credential and no media token, and shows on the list as a guest', async () => {
      const { meeting, host, first } = await guestWaiting();

      expect(first.body).toEqual({
        status: 'waiting',
        meetingId: meeting.id,
        guestToken: expect.any(String),
        guestTokenExpiresAt: expect.any(String),
        participantId: (await entry(meeting.id)).id,
      });
      expect(first.body.token).toBeUndefined();
      const { body } = await list(host, meeting.id).expect(200);
      expect(body.items).toEqual([
        expect.objectContaining({
          name: 'Priya',
          guest: true,
          participantId: first.body.participantId,
        }),
      ]);
    });

    it('gets in with a token once admitted', async () => {
      const { meeting, host, joinAsGuest, first } = await guestWaiting();
      await joinAsGuest().expect(202);

      await admit(host, meeting.id, first.body.participantId).expect(204);

      const joined = await joinAsGuest().expect(200);
      expect(joined.body).toMatchObject({ status: 'admitted', role: 'participant' });
      expect(joined.body.token).toEqual(expect.any(String));
    });

    it('is refused with a 403 once denied', async () => {
      const { meeting, host, joinAsGuest, first } = await guestWaiting();

      await deny(host, meeting.id, first.body.participantId).expect(204);

      const refused = await joinAsGuest().expect(403);
      expect(refused.body.message).toBe('The host did not admit you to this meeting');
    });

    it('is not asked to wait when the meeting has no waiting room', async () => {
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
      expect(joined.body.status).toBe('admitted');
    });
  });
});
