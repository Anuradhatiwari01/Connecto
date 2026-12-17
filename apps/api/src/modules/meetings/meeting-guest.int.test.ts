import { beforeEach, describe, expect, it } from 'vitest';

import { decodeRoomToken, helpers, inMinutes, useApp } from '../../testing/meeting-harness';
import { hashInviteToken } from './invite-token';

const GUEST_EMAIL = 'guest@example.com';

describe('guest join with an invite link (integration)', () => {
  const h = useApp();
  const { http, tokenFor, hostToken, auth, createMeeting } = helpers(h);

  let host: string;
  beforeEach(async () => {
    host = await hostToken();
  });

  const invite = (meetingId: string, email = GUEST_EMAIL, token?: string) =>
    http()
      .post(`/meetings/${meetingId}/guest-invites`)
      .set(auth(token ?? host))
      .send({ email });
  const revoke = (meetingId: string, email = GUEST_EMAIL, token?: string) =>
    http()
      .post(`/meetings/${meetingId}/guest-invites/revoke`)
      .set(auth(token ?? host))
      .send({ email });
  const guestJoin = (body: object) => http().post('/meetings/join/guest').send(body);
  const entryOf = (meetingId: string, email = GUEST_EMAIL) =>
    h.prisma.meetingParticipant.findFirstOrThrow({ where: { meetingId, inviteEmail: email } });

  /** A meeting with a guest link made, ready to use. */
  async function linked(body: Record<string, unknown> = {}) {
    const meeting = await createMeeting(body);
    const { body: link } = await invite(meeting.id).expect(200);
    return { meeting, token: link.token as string, expiresAt: link.expiresAt as string };
  }

  describe('making a link', () => {
    it('returns a token once and stores only its hash', async () => {
      const meeting = await createMeeting();
      const response = await invite(meeting.id).expect(200);

      expect(response.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const entry = await entryOf(meeting.id);
      expect(entry.inviteTokenHash).toBe(hashInviteToken(response.body.token));
      expect(entry.inviteTokenHash).not.toContain(response.body.token);
      expect(entry.inviteTokenRevokedAt).toBeNull();
    });

    it('expires a day after an instant meeting, or after the start of a scheduled one', async () => {
      const instant = await createMeeting();
      const { body } = await invite(instant.id).expect(200);
      expect(new Date(body.expiresAt).getTime() - Date.now()).toBeGreaterThan(23.9 * 3600_000);
      expect(new Date(body.expiresAt).getTime() - Date.now()).toBeLessThan(24.1 * 3600_000);

      const later = await createMeeting({ scheduledAt: inMinutes(3 * 24 * 60).toISOString() });
      const second = await invite(later.id).expect(200);
      expect(new Date(second.body.expiresAt).getTime() - Date.now()).toBeGreaterThan(
        3.9 * 86400_000,
      );
    });

    it('replaces the earlier link, which stops working', async () => {
      const first = await linked();
      const second = await invite(first.meeting.id).expect(200);

      expect(second.body.token).not.toBe(first.token);
      await guestJoin({ token: first.token, name: 'Priya' }).expect(404);
      await guestJoin({ token: second.body.token, name: 'Priya' }).expect(200);
    });

    it('is for the host or an organization admin only', async () => {
      const meeting = await createMeeting();
      await invite(meeting.id, GUEST_EMAIL, await tokenFor('other', 'participant')).expect(404);
      await invite(meeting.id, GUEST_EMAIL, await tokenFor('admin', 'org_admin')).expect(200);
    });

    it('is refused for an invitee who has an account, with 403 as for any host-only action', async () => {
      const meeting = await createMeeting({ invitees: [GUEST_EMAIL, 'other@example.com'] });
      const other = await tokenFor('other', 'participant');
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: meeting.id, inviteEmail: 'other@example.com' },
        data: {
          userId: (await h.prisma.user.findFirstOrThrow({ where: { email: 'other@example.com' } }))
            .id,
        },
      });

      await invite(meeting.id, GUEST_EMAIL, other).expect(403);
    });

    it('needs a sign in', async () => {
      const meeting = await createMeeting();
      await http()
        .post(`/meetings/${meeting.id}/guest-invites`)
        .send({ email: GUEST_EMAIL })
        .expect(401);
    });

    it('is not available in another organization', async () => {
      const meeting = await createMeeting();
      const otherOrg = (await h.prisma.organization.create({ data: { name: 'Other' } })).id;
      const outsider = await tokenFor('outsider', 'org_admin', { orgId: otherOrg });

      await invite(meeting.id, GUEST_EMAIL, outsider).expect(404);
    });

    it('needs an invitee that is on the meeting', async () => {
      const meeting = await createMeeting();
      await invite(meeting.id, 'stranger@example.com').expect(404);
      await invite(meeting.id, 'not-an-email').expect(400);
    });

    it('is refused for an invitee who has an account', async () => {
      const meeting = await createMeeting();
      await tokenFor('guest', 'participant');
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: meeting.id, inviteEmail: GUEST_EMAIL },
        data: {
          userId: (await h.prisma.user.findFirstOrThrow({ where: { email: GUEST_EMAIL } })).id,
        },
      });

      await invite(meeting.id).expect(409);
    });

    it.each(['cancelled', 'ended'] as const)('is refused for a %s meeting', async (status) => {
      const meeting = await createMeeting();
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status } });

      await invite(meeting.id).expect(409);
    });
  });

  describe('POST /meetings/join/guest', () => {
    it('gives a room token for that one room, as a participant, named as the guest typed', async () => {
      const { meeting, token } = await linked();
      const response = await guestJoin({ token, name: '  Priya  ' }).expect(200);

      const entry = await entryOf(meeting.id);
      expect(response.body).toMatchObject({
        url: process.env.LIVEKIT_URL,
        roomName: `meeting-${meeting.id}`,
        meetingId: meeting.id,
        role: 'participant',
        participantId: entry.id,
      });
      expect(response.body.guestToken).toEqual(expect.any(String));
      expect(response.body.guestToken).not.toBe(token);
      expect(entry.guestName).toBe('Priya');

      const claims = await decodeRoomToken(response.body.token);
      expect(claims.sub).toBe(entry.id);
      expect(claims.name).toBe('Priya');
      expect(claims.video).toMatchObject({ room: `meeting-${meeting.id}`, roomJoin: true });
      expect(claims.video.roomAdmin).not.toBe(true);
      expect((claims.exp as number) - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(305);
    });

    it('needs no sign in', async () => {
      const { token } = await linked();
      await guestJoin({ token, name: 'Priya' }).expect(200);
    });

    it('can be repeated with the same link, so a dropped guest can come back', async () => {
      const { token } = await linked();
      await guestJoin({ token, name: 'Priya' }).expect(200);
      await guestJoin({ token, name: 'Priya' }).expect(200);
    });

    it.each([
      ['no token', { name: 'Priya' }],
      ['a short token', { token: 'abc', name: 'Priya' }],
      ['no name', { token: 'a'.repeat(43) }],
      ['a blank name', { token: 'a'.repeat(43), name: '   ' }],
      ['a long name', { token: 'a'.repeat(43), name: 'x'.repeat(61) }],
      ['a name with a control character', { token: 'a'.repeat(43), name: 'Pri\u0000ya' }],
      ['a name that reorders text', { token: 'a'.repeat(43), name: 'Pri‮ya' }],
      ['an extra field', { token: 'a'.repeat(43), name: 'Priya', role: 'host' }],
    ])('refuses %s with 400', async (_label, body) => {
      await guestJoin(body).expect(400);
    });

    describe('every bad link is the same 404 as an unknown meeting', () => {
      async function notFoundBody(token: string) {
        const response = await guestJoin({ token, name: 'Priya' }).expect(404);
        // The request id differs on every call by design; everything else must match.
        return {
          ...(response.body as { message: string; statusCode: number }),
          requestId: undefined,
        };
      }

      it('wrong token', async () => {
        await linked();
        const known = await notFoundBody('a'.repeat(43));
        expect(known.message).toBe('Meeting not found');
      });

      it('expired token', async () => {
        const { meeting, token } = await linked();
        await h.prisma.meetingParticipant.updateMany({
          where: { meetingId: meeting.id },
          data: { inviteTokenExpiresAt: new Date(Date.now() - 1000) },
        });

        expect(await notFoundBody(token)).toEqual(await notFoundBody('b'.repeat(43)));
      });

      it('revoked token', async () => {
        const { meeting, token } = await linked();
        await revoke(meeting.id).expect(204);

        expect(await notFoundBody(token)).toEqual(await notFoundBody('b'.repeat(43)));
      });

      it('token of an invitee who has since signed in as a member', async () => {
        const { meeting, token } = await linked();
        await tokenFor('guest', 'participant');
        await h.prisma.meetingParticipant.updateMany({
          where: { meetingId: meeting.id, inviteEmail: GUEST_EMAIL },
          data: {
            userId: (await h.prisma.user.findFirstOrThrow({ where: { email: GUEST_EMAIL } })).id,
          },
        });

        expect(await notFoundBody(token)).toEqual(await notFoundBody('b'.repeat(43)));
      });

      it('the hash itself, which is not a token', async () => {
        const { meeting } = await linked();
        const { inviteTokenHash } = await entryOf(meeting.id);

        expect(inviteTokenHash).not.toBeNull();
        await guestJoin({ token: (inviteTokenHash as string).slice(0, 43), name: 'Priya' }).expect(
          404,
        );
      });

      it('a token for the host row, which could never be made but must not work if present', async () => {
        const meeting = await createMeeting();
        const hostRow = await h.prisma.meetingParticipant.findFirstOrThrow({
          where: { meetingId: meeting.id, role: 'host' },
        });
        const token = 'h'.repeat(43);
        await h.prisma.meetingParticipant.update({
          where: { id: hostRow.id },
          data: {
            inviteTokenHash: hashInviteToken(token),
            inviteTokenExpiresAt: inMinutes(60),
          },
        });

        await guestJoin({ token, name: 'Priya' }).expect(404);
      });
    });

    describe('the meeting rules apply as they do to a member', () => {
      it.each(['cancelled', 'ended'] as const)('refuses a %s meeting with 410', async (status) => {
        const { meeting, token } = await linked();
        await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status } });

        await guestJoin({ token, name: 'Priya' }).expect(410);
      });

      it('refuses before the meeting opens, and lets in 15 minutes ahead', async () => {
        const early = await linked({ scheduledAt: inMinutes(120).toISOString() });
        const response = await guestJoin({ token: early.token, name: 'Priya' }).expect(409);
        expect(response.body.message).toMatch(/^The meeting opens at /);

        const soon = await linked({ scheduledAt: inMinutes(10).toISOString() });
        await guestJoin({ token: soon.token, name: 'Priya' }).expect(200);
      });
    });
  });

  describe('revoking a link', () => {
    it('is safe to repeat, and for an invitee who never had one', async () => {
      const meeting = await createMeeting();
      await revoke(meeting.id).expect(204);
      await invite(meeting.id).expect(200);
      await revoke(meeting.id).expect(204);
      await revoke(meeting.id).expect(204);
    });

    it('is for the host or an organization admin only', async () => {
      const { meeting } = await linked();
      await revoke(meeting.id, GUEST_EMAIL, await tokenFor('other', 'participant')).expect(404);
      expect((await entryOf(meeting.id)).inviteTokenRevokedAt).toBeNull();
      await revoke(meeting.id, GUEST_EMAIL, await tokenFor('admin', 'org_admin')).expect(204);
      expect((await entryOf(meeting.id)).inviteTokenRevokedAt).not.toBeNull();
    });

    it('can be undone by making a new link', async () => {
      const { meeting, token } = await linked();
      await revoke(meeting.id).expect(204);
      await guestJoin({ token, name: 'Priya' }).expect(404);

      const fresh = await invite(meeting.id).expect(200);
      await guestJoin({ token: fresh.body.token, name: 'Priya' }).expect(200);
    });
  });
});
