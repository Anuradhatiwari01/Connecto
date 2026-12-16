import { beforeEach, describe, expect, it, vi } from 'vitest';

import { signWebhook } from '../../testing/livekit-webhook';
import { helpers, useApp } from '../../testing/meeting-harness';
import { LivekitRoomService, RoomControlUnavailableError } from '../livekit';

const closeRoom = vi.fn<(meetingId: string) => Promise<void>>();

describe('POST /meetings/:id/end (integration)', () => {
  const h = useApp({
    overrides: (builder) => builder.overrideProvider(LivekitRoomService).useValue({ closeRoom }),
  });
  const { http, auth, tokenFor, createMeeting, join } = helpers(h);

  const end = (token: string, id: string) => http().post(`/meetings/${id}/end`).set(auth(token));
  const status = async (id: string) =>
    (await h.prisma.meeting.findUniqueOrThrow({ where: { id } })).status;

  beforeEach(() => {
    closeRoom.mockReset();
    closeRoom.mockResolvedValue(undefined);
  });

  it('requires a token', async () => {
    const meeting = await createMeeting();
    await http().post(`/meetings/${meeting.id}/end`).expect(401);
  });

  it('closes the room and marks the meeting ended with an end time', async () => {
    const meeting = await createMeeting();
    const response = await end(await tokenFor('host', 'host'), meeting.id).expect(200);

    expect(response.body).toMatchObject({ id: meeting.id, status: 'ended', isHost: true });
    expect(closeRoom).toHaveBeenCalledExactlyOnceWith(meeting.id);
    const row = await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });
    expect(row.endedAt).toBeInstanceOf(Date);
    expect(row.startedAt).toBeInstanceOf(Date);
  });

  it('keeps the real start time of a live meeting', async () => {
    const meeting = await createMeeting();
    const startedAt = new Date(Date.now() - 600_000);
    await h.prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'live', startedAt },
    });

    await end(await tokenFor('host', 'host'), meeting.id).expect(200);

    const row = await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });
    expect(row.startedAt).toEqual(startedAt);
    expect(row.status).toBe('ended');
  });

  it('stops anyone joining afterwards', async () => {
    const meeting = await createMeeting();
    await end(await tokenFor('host', 'host'), meeting.id).expect(200);

    await join(await tokenFor('guest', 'participant'), meeting.joinCode).expect(410);
  });

  it('is safe to repeat: the second call changes nothing and does not touch the media server', async () => {
    const meeting = await createMeeting();
    const host = await tokenFor('host', 'host');
    await end(host, meeting.id).expect(200);
    const first = await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });

    await end(host, meeting.id).expect(200);

    expect(closeRoom).toHaveBeenCalledTimes(1);
    expect(
      (await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } })).endedAt,
    ).toEqual(first.endedAt);
  });

  it('ends once when the host double clicks', async () => {
    const meeting = await createMeeting();
    const host = await tokenFor('host', 'host');

    const results = await Promise.all([end(host, meeting.id), end(host, meeting.id)]);

    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await status(meeting.id)).toBe('ended');
  });

  it('lets an organization admin end a meeting they do not host', async () => {
    const meeting = await createMeeting();
    const response = await end(await tokenFor('boss', 'org_admin'), meeting.id).expect(200);

    expect(response.body).toMatchObject({ status: 'ended', isHost: false });
    expect(await status(meeting.id)).toBe('ended');
  });

  it('refuses an invitee (wrong role) and another host (not found), and changes nothing', async () => {
    const meeting = await createMeeting();

    await end(await tokenFor('guest', 'participant'), meeting.id).expect(403);
    await end(await tokenFor('otherhost', 'host'), meeting.id).expect(404);
    expect(await status(meeting.id)).toBe('scheduled');
    expect(closeRoom).not.toHaveBeenCalled();
  });

  it('does not reach into another organization, not even for an admin', async () => {
    const meeting = await createMeeting();
    const other = await h.prisma.organization.create({ data: { name: 'Other' } });
    const outsider = await tokenFor('outsider', 'org_admin', { orgId: other.id });

    await end(outsider, meeting.id).expect(404);
    expect(await status(meeting.id)).toBe('scheduled');
  });

  it('answers 404 for an unknown id and 400 for a malformed one', async () => {
    const host = await tokenFor('host', 'host');

    await end(host, '0192f6a0-0000-7000-8000-000000000009').expect(404);
    await end(host, 'nope').expect(400);
  });

  it('refuses to end a cancelled meeting', async () => {
    const meeting = await createMeeting();
    await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });

    await end(await tokenFor('host', 'host'), meeting.id).expect(409);
    expect(await status(meeting.id)).toBe('cancelled');
    expect(closeRoom).not.toHaveBeenCalled();
  });

  it('changes nothing and answers 503 when the media server cannot be reached', async () => {
    const meeting = await createMeeting();
    closeRoom.mockRejectedValue(new RoomControlUnavailableError());

    const response = await end(await tokenFor('host', 'host'), meeting.id).expect(503);

    expect(response.body.message).toMatch(/try again/i);
    expect(await status(meeting.id)).toBe('scheduled');

    closeRoom.mockResolvedValue(undefined);
    await end(await tokenFor('host', 'host'), meeting.id).expect(200);
    expect(await status(meeting.id)).toBe('ended');
  });

  it('does not let a later room_finished webhook change the end time', async () => {
    const meeting = await createMeeting();
    await end(await tokenFor('host', 'host'), meeting.id).expect(200);
    const first = await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });

    const signed = await signWebhook({
      event: 'room_finished',
      room: { name: `meeting-${meeting.id}` },
      createdAt: Math.floor(Date.now() / 1000) + 60,
    });
    await http()
      .post('/webhooks/livekit')
      .set('content-type', 'application/webhook+json')
      .set('authorization', signed.authorization)
      .send(signed.body)
      .expect(200);

    expect(
      (await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } })).endedAt,
    ).toEqual(first.endedAt);
  });
});
