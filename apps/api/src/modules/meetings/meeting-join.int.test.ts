import { describe, expect, it } from 'vitest';

import { decodeRoomToken, helpers, inMinutes, useApp } from '../../testing/meeting-harness';
import { hashPasscode } from './passcode';

describe('POST /meetings/:code/join (integration)', () => {
  const h = useApp();
  const { http, tokenFor, hostToken, guestToken, createMeeting, join } = helpers(h);

  describe('who may join', () => {
    it('requires a token', async () => {
      const { joinCode } = await createMeeting();
      await http().post(`/meetings/${joinCode}/join`).expect(401);
    });

    it('gives the host a room token with host rights', async () => {
      const meeting = await createMeeting();
      const response = await join(await hostToken(), meeting.joinCode).expect(200);

      expect(response.body).toMatchObject({
        url: process.env.LIVEKIT_URL,
        roomName: `meeting-${meeting.id}`,
        meetingId: meeting.id,
        role: 'host',
        expiresAt: expect.any(String),
      });
      const claims = await decodeRoomToken(response.body.token);
      expect(claims.video).toMatchObject({
        room: `meeting-${meeting.id}`,
        roomJoin: true,
        canPublish: true,
        roomAdmin: true,
      });
      const host = await h.prisma.user.findFirstOrThrow({ where: { email: 'host@example.com' } });
      expect(claims.sub).toBe(host.id);
    });

    it('gives an invitee a room token without admin rights', async () => {
      const meeting = await createMeeting();
      const response = await join(await guestToken(), meeting.joinCode).expect(200);
      const claims = await decodeRoomToken(response.body.token);

      expect(response.body.role).toBe('participant');
      expect(claims.video).toMatchObject({ room: `meeting-${meeting.id}`, canPublish: true });
      expect(claims.video.roomAdmin).not.toBe(true);
      expect(claims.name).toBe('guest');
    });

    it('is valid only for a few minutes', async () => {
      const meeting = await createMeeting();
      const { body } = await join(await guestToken(), meeting.joinCode).expect(200);
      const claims = await decodeRoomToken(body.token);

      expect((claims.exp as number) - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(305);
      expect(new Date(body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(305_000);
    });

    it('lets an organization admin who is not invited be refused like anyone else', async () => {
      const meeting = await createMeeting();
      await join(await tokenFor('admin', 'org_admin'), meeting.joinCode).expect(404);
    });

    it.each([
      ['upper case', (code: string) => code.toUpperCase()],
      ['no dashes', (code: string) => code.replaceAll('-', '')],
      ['spaces instead of dashes', (code: string) => code.replaceAll('-', ' ')],
    ])('accepts the code typed in %s', async (_label, transform) => {
      const meeting = await createMeeting();
      await join(await guestToken(), transform(meeting.joinCode)).expect(200);
    });

    it('remembers which user an email invite belonged to', async () => {
      const meeting = await createMeeting();
      const before = await h.prisma.meetingParticipant.findFirstOrThrow({
        where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
      });
      expect(before.userId).toBeNull();

      await join(await guestToken(), meeting.joinCode).expect(200);
      const guest = await h.prisma.user.findFirstOrThrow({ where: { email: 'guest@example.com' } });
      const after = await h.prisma.meetingParticipant.findUniqueOrThrow({
        where: { id: before.id },
      });
      expect(after.userId).toBe(guest.id);
    });
  });

  describe('refusals that must look the same', () => {
    it('answers an unknown code and an uninvited colleague with the same 404', async () => {
      const meeting = await createMeeting();
      const colleague = await tokenFor('colleague', 'participant');

      const uninvited = await join(colleague, meeting.joinCode).expect(404);
      const unknown = await join(colleague, 'aaaa-bbbb-cccc-dddd').expect(404);
      const malformed = await join(colleague, 'not-a-code').expect(404);

      expect(uninvited.body.message).toBe(unknown.body.message);
      expect(uninvited.body.message).toBe(malformed.body.message);
      expect(uninvited.body.statusCode).toBe(unknown.body.statusCode);
      expect(JSON.stringify(uninvited.body)).not.toContain('invite');
    });

    it('answers a user of another organization with the same 404, even if invited by email', async () => {
      const meeting = await createMeeting();
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });

      await join(
        await tokenFor('guest', 'participant', { org_id: other.id }),
        meeting.joinCode,
      ).expect(404);
    });

    it('does not issue anything for a code that merely looks like an injection', async () => {
      await join(await guestToken(), "x' OR '1'='1").expect(404);
    });
  });

  describe('meeting state', () => {
    it.each([
      ['cancelled', 'This meeting was cancelled'],
      ['ended', 'This meeting has ended'],
    ] as const)(
      'answers 410 for a %s meeting, for host and invitee alike',
      async (status, message) => {
        const meeting = await createMeeting();
        await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status } });

        for (const token of [await hostToken(), await guestToken()]) {
          const response = await join(token, meeting.joinCode).expect(410);
          expect(response.body.message).toBe(message);
        }
      },
    );

    it('still answers 404 to an uninvited user for a cancelled meeting', async () => {
      const meeting = await createMeeting();
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });

      await join(await tokenFor('colleague', 'participant'), meeting.joinCode).expect(404);
    });

    it('keeps invitees out until 15 minutes before the start, but lets the host in', async () => {
      const meeting = await createMeeting({ scheduledAt: inMinutes(120).toISOString() });

      const early = await join(await guestToken(), meeting.joinCode).expect(409);
      expect(early.body.message).toMatch(/^The meeting opens at \d{4}-\d{2}-\d{2}T/);
      await join(await hostToken(), meeting.joinCode).expect(200);
    });

    it('lets invitees in once the meeting is about to start', async () => {
      const meeting = await createMeeting({ scheduledAt: inMinutes(10).toISOString() });
      await join(await guestToken(), meeting.joinCode).expect(200);
    });
  });

  describe('passcode and waiting room are off by default', () => {
    it('ignores a stored passcode and an admission state', async () => {
      const meeting = await createMeeting();
      await h.prisma.meeting.update({
        where: { id: meeting.id },
        data: { passcodeHash: await hashPasscode('482913') },
      });
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
        data: { admissionStatus: 'denied' },
      });

      await join(await guestToken(), meeting.joinCode).expect(200);
    });
  });

  it('documents the route in the OpenAPI spec', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    expect(body.paths['/meetings/{code}/join']).toHaveProperty('post');
  });
});

describe('POST /meetings/:code/join rate limit (integration)', () => {
  const h = useApp({ rateLimit: true });
  const { guestToken, createMeeting, join } = helpers(h);

  it('answers 429 when a client keeps guessing codes', async () => {
    await createMeeting();
    const guest = await guestToken();

    const statuses: number[] = [];
    for (let i = 0; i < 35; i += 1) {
      statuses.push((await join(guest, 'aaaa-bbbb-cccc-dddd')).status);
    }

    expect(statuses.slice(0, 30).every((status) => status === 404)).toBe(true);
    expect(statuses.slice(30)).toContain(429);
  });
});
