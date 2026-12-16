import { describe, expect, it } from 'vitest';

import { signWebhook, type WebhookPayload } from '../../testing/livekit-webhook';
import { helpers, useApp } from '../../testing/meeting-harness';
import { roomNameForMeeting } from '../livekit';

const T0 = 1_800_000_000;

describe('LiveKit webhooks (integration)', () => {
  const h = useApp();
  const { http, createMeeting } = helpers(h);

  const post = (
    signed: { body: string; authorization?: string },
    contentType = 'application/webhook+json',
  ) => {
    const call = http().post('/webhooks/livekit').set('content-type', contentType);
    return (signed.authorization ? call.set('authorization', signed.authorization) : call).send(
      signed.body,
    );
  };
  const send = async (payload: WebhookPayload) => post(await signWebhook(payload));

  /** A meeting made through the API, and the host's user id (the identity LiveKit sees). */
  async function setup() {
    const meeting = await createMeeting();
    const host = await h.prisma.user.findFirstOrThrow({ where: { email: 'host@example.com' } });
    const room = roomNameForMeeting(meeting.id);
    return {
      meeting,
      host,
      room,
      started: (at = T0) => send({ event: 'room_started', room: { name: room }, createdAt: at }),
      finished: (at = T0) => send({ event: 'room_finished', room: { name: room }, createdAt: at }),
      joined: (at: number, identity = host.id) =>
        send({
          event: 'participant_joined',
          room: { name: room },
          participant: { identity },
          createdAt: at,
        }),
      left: (at: number, identity = host.id) =>
        send({
          event: 'participant_left',
          room: { name: room },
          participant: { identity },
          createdAt: at,
        }),
      meetingRow: () => h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } }),
      hostRow: () =>
        h.prisma.meetingParticipant.findFirstOrThrow({
          where: { meetingId: meeting.id, userId: host.id },
        }),
    };
  }
  const seconds = (date: Date | null) => (date ? Math.floor(date.getTime() / 1000) : null);

  describe('verification', () => {
    it('refuses a request with no signature', async () => {
      const { body } = await signWebhook({
        event: 'room_finished',
        room: { name: 'x' },
        createdAt: T0,
      });
      await post({ body }).expect(401);
    });

    it('refuses a signature made with another secret', async () => {
      const { room, meeting, meetingRow } = await setup();
      const forged = await signWebhook(
        { event: 'room_finished', room: { name: room }, createdAt: T0 },
        { secret: 'x'.repeat(32) },
      );

      await post(forged).expect(401);
      expect((await meetingRow()).status).toBe('scheduled');
      expect(meeting.id).toBeDefined();
    });

    it('refuses a body that was changed after signing', async () => {
      const { room, meetingRow } = await setup();
      const original = await signWebhook({
        event: 'room_started',
        room: { name: room },
        createdAt: T0,
      });
      const tampered = JSON.stringify({ ...JSON.parse(original.body), event: 'room_finished' });

      await post({ body: tampered, authorization: original.authorization }).expect(401);
      expect((await meetingRow()).status).toBe('scheduled');
    });

    it('refuses garbage in the authorization header', async () => {
      await post({ body: '{}', authorization: 'not-a-jwt' }).expect(401);
    });

    it('refuses a body sent as ordinary JSON, since the signature covers the raw bytes', async () => {
      const signed = await signWebhook({
        event: 'room_started',
        room: { name: 'x' },
        createdAt: T0,
      });
      await post(signed, 'application/json').expect(401);
    });

    it('answers 200 to a verified event it has no use for', async () => {
      const { room } = await setup();
      await send({ event: 'track_published', room: { name: room }, createdAt: T0 }).then((r) =>
        expect(r.status).toBe(200),
      );
    });
  });

  describe('meeting lifecycle', () => {
    it('marks the meeting live when the room starts', async () => {
      const { started, meetingRow } = await setup();
      await started().then((r) => expect(r.status).toBe(200));

      const meeting = await meetingRow();
      expect(meeting.status).toBe('live');
      expect(seconds(meeting.startedAt)).toBe(T0);
    });

    it('ends the meeting when the room finishes', async () => {
      const { started, finished, meetingRow } = await setup();
      await started(T0);
      await finished(T0 + 600);

      const meeting = await meetingRow();
      expect(meeting.status).toBe('ended');
      expect(seconds(meeting.startedAt)).toBe(T0);
      expect(seconds(meeting.endedAt)).toBe(T0 + 600);
    });

    it('records a start time even if the start event never arrived', async () => {
      const { finished, meetingRow } = await setup();
      await finished(T0 + 600);

      const meeting = await meetingRow();
      expect(meeting.status).toBe('ended');
      expect(seconds(meeting.startedAt)).toBe(T0 + 600);
    });

    it('changes nothing when the same event is delivered again', async () => {
      const { started, finished, meetingRow } = await setup();
      await started(T0);
      await finished(T0 + 600);
      const once = await meetingRow();

      await started(T0);
      await finished(T0 + 600);
      await finished(T0 + 900);

      const again = await meetingRow();
      expect(again.status).toBe('ended');
      expect(again.endedAt).toEqual(once.endedAt);
      expect(again.startedAt).toEqual(once.startedAt);
    });

    it('does not reopen an ended meeting when the start event arrives late', async () => {
      const { started, finished, meetingRow } = await setup();
      await finished(T0 + 600);
      await started(T0);

      const meeting = await meetingRow();
      expect(meeting.status).toBe('ended');
      expect(seconds(meeting.endedAt)).toBe(T0 + 600);
    });

    it('never touches a cancelled meeting', async () => {
      const { meeting, started, finished, meetingRow } = await setup();
      await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });
      await started();
      await finished();

      expect((await meetingRow()).status).toBe('cancelled');
    });

    it('only changes the meeting named by the room', async () => {
      const { started } = await setup();
      const other = await createMeeting({ title: 'Other' });
      await started();

      const row = await h.prisma.meeting.findUniqueOrThrow({ where: { id: other.id } });
      expect(row.status).toBe('scheduled');
    });
  });

  describe('attendance', () => {
    it('records when a person joins and leaves', async () => {
      const { joined, left, hostRow } = await setup();
      await joined(T0 + 10);
      await left(T0 + 100);

      const row = await hostRow();
      expect(seconds(row.joinedAt)).toBe(T0 + 10);
      expect(seconds(row.lastJoinedAt)).toBe(T0 + 10);
      expect(seconds(row.leftAt)).toBe(T0 + 100);
    });

    it('keeps the first join and the latest leave across a rejoin', async () => {
      const { joined, left, hostRow } = await setup();
      await joined(T0 + 10);
      await left(T0 + 100);
      await joined(T0 + 200);
      await left(T0 + 300);

      const row = await hostRow();
      expect(seconds(row.joinedAt)).toBe(T0 + 10);
      expect(seconds(row.lastJoinedAt)).toBe(T0 + 200);
      expect(seconds(row.leftAt)).toBe(T0 + 300);
    });

    it('shows someone as still present after a rejoin, even if an old leave is redelivered', async () => {
      const { joined, left, hostRow } = await setup();
      await joined(T0 + 10);
      await left(T0 + 100);
      await joined(T0 + 200);
      await left(T0 + 100);

      const row = await hostRow();
      expect(seconds(row.lastJoinedAt)).toBe(T0 + 200);
      expect(seconds(row.leftAt)).toBe(T0 + 100);
      expect(row.lastJoinedAt! > row.leftAt!).toBe(true);
    });

    it('gives the same result whatever order the events arrive in', async () => {
      const first = await setup();
      await first.left(T0 + 100);
      await first.joined(T0 + 200);
      await first.joined(T0 + 10);
      const shuffled = await first.hostRow();

      await h.prisma.meetingParticipant.update({
        where: { id: shuffled.id },
        data: { joinedAt: null, lastJoinedAt: null, leftAt: null },
      });
      await first.joined(T0 + 10);
      await first.left(T0 + 100);
      await first.joined(T0 + 200);
      const ordered = await first.hostRow();

      expect({ j: ordered.joinedAt, l: ordered.lastJoinedAt, x: ordered.leftAt }).toEqual({
        j: shuffled.joinedAt,
        l: shuffled.lastJoinedAt,
        x: shuffled.leftAt,
      });
    });

    it('records an invitee once they have joined through the API and appear in the room', async () => {
      const { meeting, joined } = await setup();
      const { guestToken, join } = helpers(h);
      await join(await guestToken(), meeting.joinCode).expect(200);
      const guest = await h.prisma.user.findFirstOrThrow({ where: { email: 'guest@example.com' } });

      await joined(T0 + 5, guest.id);

      const row = await h.prisma.meetingParticipant.findFirstOrThrow({
        where: { meetingId: meeting.id, userId: guest.id },
      });
      expect(seconds(row.joinedAt)).toBe(T0 + 5);
    });

    it('ignores identities that are not users, such as recording services', async () => {
      const { room, hostRow } = await setup();
      await send({
        event: 'participant_joined',
        room: { name: room },
        participant: { identity: 'EG_recorder' },
        createdAt: T0,
      }).then((r) => expect(r.status).toBe(200));

      expect((await hostRow()).joinedAt).toBeNull();
    });

    it('ignores a user who is not in this meeting', async () => {
      const { joined, meeting } = await setup();
      await joined(T0, '0192f6a0-0000-7000-8000-000000000009').then((r) =>
        expect(r.status).toBe(200),
      );

      expect(
        await h.prisma.meetingParticipant.count({
          where: { meetingId: meeting.id, joinedAt: { not: null } },
        }),
      ).toBe(0);
    });
  });

  describe('events for rooms that are not ours', () => {
    it.each([
      ['an unknown meeting', 'meeting-0192f6a0-0000-7000-8000-000000000009'],
      ['a room that is not a meeting', 'lobby'],
    ])('answers 200 and changes nothing for %s', async (_label, name) => {
      const { meetingRow } = await setup();
      await send({ event: 'room_finished', room: { name }, createdAt: T0 }).then((r) =>
        expect(r.status).toBe(200),
      );

      expect((await meetingRow()).status).toBe('scheduled');
    });
  });
});
