import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';
import { LivekitRoomService, RoomControlUnavailableError } from '../livekit';

const GUEST_EMAIL = 'guest@example.com';

const rooms = {
  muteMicrophone: vi.fn<(meetingId: string, identity: string) => Promise<void>>(),
  requestCameraOff: vi.fn<(meetingId: string, identity: string) => Promise<void>>(),
  removeParticipant: vi.fn<(meetingId: string, identity: string) => Promise<void>>(),
};

describe('host controls: mute, camera request and remove (integration)', () => {
  const h = useApp({
    rateLimit: false,
    overrides: (builder) => builder.overrideProvider(LivekitRoomService).useValue(rooms),
  });
  const { http, auth, tokenFor, hostToken, guestToken, createMeeting, join } = helpers(h);

  const act = (token: string, meetingId: string, identity: string, action: string) =>
    http().post(`/meetings/${meetingId}/participants/${identity}/${action}`).set(auth(token));

  /** A meeting whose invitee has joined, so their row is linked to their account. */
  async function withGuestInCall() {
    const meeting = await createMeeting();
    const guest = await guestToken();
    await join(guest, meeting.joinCode).expect(200);
    const row = await h.prisma.meetingParticipant.findFirstOrThrow({
      where: { meetingId: meeting.id, inviteEmail: GUEST_EMAIL },
    });
    const { hostId } = await h.prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });
    return { meeting, guest, identity: row.userId as string, hostId };
  }

  beforeEach(() => {
    rooms.muteMicrophone.mockReset().mockResolvedValue(undefined);
    rooms.requestCameraOff.mockReset().mockResolvedValue(undefined);
    rooms.removeParticipant.mockReset().mockResolvedValue(undefined);
  });

  it('requires a token', async () => {
    const { meeting, identity } = await withGuestInCall();

    await http().post(`/meetings/${meeting.id}/participants/${identity}/mute`).expect(401);
  });

  it('lets only the host act, and refuses an invitee with 403', async () => {
    const { meeting, guest, identity } = await withGuestInCall();

    await act(guest, meeting.id, identity, 'mute').expect(403);
    await act(guest, meeting.id, identity, 'request-camera-off').expect(403);
    await act(guest, meeting.id, identity, 'remove').expect(403);
    expect(rooms.muteMicrophone).not.toHaveBeenCalled();
    expect(rooms.removeParticipant).not.toHaveBeenCalled();
  });

  it('hides a meeting from someone outside it with 404', async () => {
    const { meeting, identity } = await withGuestInCall();
    const stranger = await tokenFor('stranger', 'participant');

    await act(stranger, meeting.id, identity, 'mute').expect(404);
  });

  it('hides a meeting from a host of another organization with 404', async () => {
    const { meeting, identity } = await withGuestInCall();
    const other = await h.prisma.organization.create({ data: { name: 'Other clinic' } });
    const outsider = await tokenFor('outsider', 'host', { orgId: other.id });

    await act(outsider, meeting.id, identity, 'remove').expect(404);
    expect(rooms.removeParticipant).not.toHaveBeenCalled();
  });

  it('refuses the host acting on themselves with 403', async () => {
    const { meeting, hostId } = await withGuestInCall();

    await act(await hostToken(), meeting.id, hostId, 'mute').expect(403);
    expect(rooms.muteMicrophone).not.toHaveBeenCalled();
  });

  it('returns 404 for a person who is not in this meeting', async () => {
    const { meeting } = await withGuestInCall();

    await act(await hostToken(), meeting.id, randomUUID(), 'mute').expect(404);
  });

  it('mutes the person', async () => {
    const { meeting, identity } = await withGuestInCall();

    await act(await hostToken(), meeting.id, identity, 'mute').expect(204);

    expect(rooms.muteMicrophone).toHaveBeenCalledExactlyOnceWith(meeting.id, identity);
  });

  it('sends the camera-off request to the person', async () => {
    const { meeting, identity } = await withGuestInCall();

    await act(await hostToken(), meeting.id, identity, 'request-camera-off').expect(204);

    expect(rooms.requestCameraOff).toHaveBeenCalledExactlyOnceWith(meeting.id, identity);
  });

  it('removes the person and refuses their next join until the host admits them', async () => {
    const { meeting, guest, identity } = await withGuestInCall();

    await act(await hostToken(), meeting.id, identity, 'remove').expect(204);

    expect(rooms.removeParticipant).toHaveBeenCalledExactlyOnceWith(meeting.id, identity);
    const row = await h.prisma.meetingParticipant.findFirstOrThrow({
      where: { meetingId: meeting.id, inviteEmail: GUEST_EMAIL },
    });
    expect(row.admissionStatus).toBe('denied');
    await join(guest, meeting.joinCode).expect(403);
  });

  it('refuses a removed person even when the waiting room is switched off', async () => {
    const meeting = await createMeeting({ waitingRoomEnabled: false });
    const guest = await guestToken();
    await join(guest, meeting.joinCode).expect(200);
    const row = await h.prisma.meetingParticipant.findFirstOrThrow({
      where: { meetingId: meeting.id, inviteEmail: GUEST_EMAIL },
    });

    await act(await hostToken(), meeting.id, row.userId as string, 'remove').expect(204);

    await join(guest, meeting.joinCode).expect(403);
  });

  it('answers 503 and changes nothing when the media server is down', async () => {
    const { meeting, identity } = await withGuestInCall();
    rooms.muteMicrophone.mockRejectedValue(new RoomControlUnavailableError());

    await act(await hostToken(), meeting.id, identity, 'mute').expect(503);
  });

  it('refuses actions once the meeting has ended', async () => {
    const { meeting, identity } = await withGuestInCall();
    await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'ended' } });

    await act(await hostToken(), meeting.id, identity, 'mute').expect(409);
    expect(rooms.muteMicrophone).not.toHaveBeenCalled();
  });
});
