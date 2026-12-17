import { afterAll, describe, expect, it, vi } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

// Runs before the imports below load the config, which reads the environment once.
vi.hoisted(() => {
  process.env.FEATURE_WAITING_ROOM = 'true';
});
afterAll(() => {
  delete process.env.FEATURE_WAITING_ROOM;
});

describe('POST /meetings/:code/join with the waiting room flag on (integration)', () => {
  const h = useApp();
  const { hostToken, guestToken, createMeeting, join } = helpers(h);

  const guestEntry = (meetingId: string) =>
    h.prisma.meetingParticipant.findFirstOrThrow({
      where: { meetingId, inviteEmail: 'guest@example.com' },
    });

  it('puts a new invitee in the waiting room and answers 202 without a token', async () => {
    const meeting = await createMeeting({ waitingRoomEnabled: true });
    const response = await join(await guestToken(), meeting.joinCode).expect(202);

    expect(response.body).toMatchObject({ status: 'waiting', meetingId: meeting.id });
    expect((await guestEntry(meeting.id)).admissionStatus).toBe('waiting');
  });

  it('keeps answering waiting while waiting', async () => {
    const meeting = await createMeeting({ waitingRoomEnabled: true });
    const guest = await guestToken();
    await join(guest, meeting.joinCode).expect(202);
    await join(guest, meeting.joinCode).expect(202);
  });

  it('lets an admitted invitee in', async () => {
    const meeting = await createMeeting({ waitingRoomEnabled: true });
    await h.prisma.meetingParticipant.updateMany({
      where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
      data: { admissionStatus: 'admitted' },
    });

    await join(await guestToken(), meeting.joinCode).expect(200);
  });

  it('refuses an invitee the host denied', async () => {
    const meeting = await createMeeting({ waitingRoomEnabled: true });
    await h.prisma.meetingParticipant.updateMany({
      where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
      data: { admissionStatus: 'denied' },
    });

    const response = await join(await guestToken(), meeting.joinCode).expect(403);
    expect(response.body.message).toBe('The host did not admit you to this meeting');
  });

  it('lets invitees straight in when the host did not switch the waiting room on', async () => {
    const meeting = await createMeeting();

    await join(await guestToken(), meeting.joinCode).expect(200);
    expect((await guestEntry(meeting.id)).admissionStatus).toBeNull();
  });

  it('keeps refusing an invitee the host denied after the waiting room is switched off', async () => {
    const meeting = await createMeeting();
    await h.prisma.meetingParticipant.updateMany({
      where: { meetingId: meeting.id, inviteEmail: 'guest@example.com' },
      data: { admissionStatus: 'denied' },
    });

    await join(await guestToken(), meeting.joinCode).expect(403);
  });

  it('never makes the host wait', async () => {
    const meeting = await createMeeting({ waitingRoomEnabled: true });
    await join(await hostToken(), meeting.joinCode).expect(200);
  });
});
