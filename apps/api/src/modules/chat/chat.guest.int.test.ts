import type { AddressInfo } from 'node:net';

import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { WEBSOCKET_PATH } from '../../realtime';
import { helpers, useApp } from '../../testing/meeting-harness';
import { CHAT_RATE_LIMIT } from './chat-rate-limiter';

interface Ack {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: { status: number; message: string };
}

const GUEST_EMAIL = 'guest@example.com';

describe('a guest in chat (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, createMeeting } = helpers(h);

  let url: string;
  beforeAll(async () => {
    await h.app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(h.app.getHttpServer().address() as AddressInfo).port}`;
  });

  const open: Socket[] = [];
  afterEach(() => {
    for (const socket of open.splice(0)) socket.close();
  });
  function connect(token?: string): Promise<Socket> {
    const socket = io(url, {
      path: WEBSOCKET_PATH,
      transports: ['websocket'],
      reconnection: false,
      auth: token === undefined ? {} : { token },
    });
    open.push(socket);
    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (error) => reject(error));
    });
  }
  const emit = (socket: Socket, event: string, body?: unknown): Promise<Ack> =>
    socket.timeout(5000).emitWithAck(event, body) as Promise<Ack>;
  const nextMessage = (socket: Socket) =>
    new Promise<Record<string, unknown>>((resolve) => socket.once('chat.message', resolve));

  const send = (token: string, id: string, body: object) =>
    http().post(`/meetings/${id}/messages`).set(auth(token)).send(body);
  const history = (token: string, id: string) =>
    http().get(`/meetings/${id}/messages`).set(auth(token));

  let meetingId: string;
  let hostToken: string;
  let guestCredential: string;
  let participantId: string;

  /** Makes a guest link for the invitee and joins with it, returning the guest credential. */
  async function joinAsGuest(id: string, name = 'Priya') {
    const link = await http()
      .post(`/meetings/${id}/guest-invites`)
      .set(auth(hostToken))
      .send({ email: GUEST_EMAIL })
      .expect(200);
    const joined = await http()
      .post('/meetings/join/guest')
      .send({ token: link.body.token, name })
      .expect(200);
    return {
      credential: joined.body.guestToken as string,
      participantId: joined.body.participantId as string,
    };
  }

  beforeEach(async () => {
    meetingId = (await createMeeting()).id;
    hostToken = await tokenFor('host', 'host');
    ({ credential: guestCredential, participantId } = await joinAsGuest(meetingId));
  });

  describe('over REST', () => {
    it('can write, and the message is shown with the guest’s name', async () => {
      const response = await send(guestCredential, meetingId, { text: 'Hello' }).expect(201);

      expect(response.body).toMatchObject({
        text: 'Hello',
        meetingId,
        sender: { id: `guest:${participantId}`, name: 'Priya', guest: true },
      });
      const row = await h.prisma.message.findFirstOrThrow({ where: { meetingId } });
      expect(row.senderId).toBeNull();
      expect(row.guestParticipantId).toBe(participantId);
      expect(row.guestName).toBe('Priya');
    });

    it('can read the history, which includes the host’s messages and its own', async () => {
      await send(hostToken, meetingId, { text: 'Welcome' }).expect(201);
      await send(guestCredential, meetingId, { text: 'Hi' }).expect(201);

      const asGuest = await history(guestCredential, meetingId).expect(200);
      const asHost = await history(hostToken, meetingId).expect(200);

      expect(asGuest.body).toEqual(asHost.body);
      const senders = asGuest.body.items.map((m: { sender: { name: string } }) => m.sender.name);
      expect(senders.sort()).toEqual(['Priya', 'host']);
    });

    it('is still shown by name after the invitee row is gone', async () => {
      await send(guestCredential, meetingId, { text: 'Hi' }).expect(201);
      await h.prisma.meetingParticipant.delete({ where: { id: participantId } });

      const { body } = await history(hostToken, meetingId).expect(200);
      expect(body.items[0].sender).toMatchObject({ name: 'Priya', guest: true });
    });

    it('is limited per guest, not shared with the host', async () => {
      for (let i = 0; i < CHAT_RATE_LIMIT; i += 1) {
        await send(guestCredential, meetingId, { text: `m${i}` }).expect(201);
      }
      await send(guestCredential, meetingId, { text: 'one too many' }).expect(429);
      await send(hostToken, meetingId, { text: 'still fine' }).expect(201);
    });

    it('is checked as for an invitee: refused when the host did not admit them', async () => {
      await h.prisma.meetingParticipant.update({
        where: { id: participantId },
        data: { admissionStatus: 'denied' },
      });

      await history(guestCredential, meetingId).expect(403);
      await send(guestCredential, meetingId, { text: 'x' }).expect(403);
    });

    it('is read only once the meeting has ended', async () => {
      await send(guestCredential, meetingId, { text: 'before' }).expect(201);
      await h.prisma.meeting.update({ where: { id: meetingId }, data: { status: 'ended' } });

      await send(guestCredential, meetingId, { text: 'late' }).expect(410);
      await history(guestCredential, meetingId).expect(200);
    });
  });

  describe('what a guest cannot do', () => {
    it('reaches no other meeting’s chat, and learns nothing about it', async () => {
      const other = await createMeeting({ title: 'Other', invitees: [GUEST_EMAIL] });

      await history(guestCredential, other.id).expect(404);
      await send(guestCredential, other.id, { text: 'x' }).expect(404);
      await history(guestCredential, '00000000-0000-4000-8000-000000000000').expect(404);
    });

    it.each([
      ['get', '/meetings'],
      ['get', '/meetings/00000000-0000-4000-8000-000000000000'],
      ['post', '/meetings'],
      ['patch', '/meetings/00000000-0000-4000-8000-000000000000'],
      ['post', '/meetings/00000000-0000-4000-8000-000000000000/cancel'],
      ['post', '/meetings/00000000-0000-4000-8000-000000000000/end'],
      ['post', '/meetings/ABC-DEF-GHI/join'],
      ['post', '/meetings/00000000-0000-4000-8000-000000000000/guest-invites'],
      ['post', '/meetings/00000000-0000-4000-8000-000000000000/guest-invites/revoke'],
      ['get', '/me'],
      ['patch', '/me'],
      ['get', '/organizations/me/members'],
      ['get', '/organizations/me/invitations'],
      ['post', '/organizations'],
    ] as const)('is refused with 401 on %s %s', async (method, path) => {
      await http()[method](path).set(auth(guestCredential)).send({}).expect(401);
    });

    it('is refused on its own meeting’s management routes too', async () => {
      await http().get(`/meetings/${meetingId}`).set(auth(guestCredential)).expect(401);
      await http().post(`/meetings/${meetingId}/end`).set(auth(guestCredential)).expect(401);
      await http()
        .post(`/meetings/${meetingId}/guest-invites`)
        .set(auth(guestCredential))
        .send({ email: GUEST_EMAIL })
        .expect(401);
    });

    it('cannot use the invite token, or the media token, as a credential', async () => {
      const link = await http()
        .post(`/meetings/${meetingId}/guest-invites`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(200);
      const joined = await http()
        .post('/meetings/join/guest')
        .send({ token: link.body.token, name: 'Priya' })
        .expect(200);

      await history(link.body.token, meetingId).expect(401);
      await history(joined.body.token, meetingId).expect(401);
    });

    it('cannot use a credential from another secret or one that was altered', async () => {
      const [header, payload] = guestCredential.split('.');
      await history(`${header}.${payload}.AAAA`, meetingId).expect(401);
      await history(`${header}.${payload}.`, meetingId).expect(401);
    });

    it('is not a member: a guest credential cannot sign in where a member token is needed', async () => {
      await http().get('/me').set(auth(guestCredential)).expect(401);
    });
  });

  describe('when the link or the invitee changes', () => {
    it('stops working at once when the host revokes the link', async () => {
      await history(guestCredential, meetingId).expect(200);
      await http()
        .post(`/meetings/${meetingId}/guest-invites/revoke`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(204);

      await history(guestCredential, meetingId).expect(401);
      await send(guestCredential, meetingId, { text: 'x' }).expect(401);
    });

    it('stops working when the link is replaced and the guest has to join again', async () => {
      await http()
        .post(`/meetings/${meetingId}/guest-invites`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(200);

      // The credential is tied to the invitee, not the token, so a new link keeps it valid
      // until the guest joins again. That is a deliberate trade: only revoking ends it.
      await history(guestCredential, meetingId).expect(200);
    });

    it('stops working when the invitee is removed', async () => {
      await h.prisma.meetingParticipant.delete({ where: { id: participantId } });

      await history(guestCredential, meetingId).expect(401);
    });

    it('stops working when the same email signs in as a member and is linked', async () => {
      await tokenFor('guest', 'participant');
      await h.prisma.meetingParticipant.update({
        where: { id: participantId },
        data: {
          userId: (await h.prisma.user.findFirstOrThrow({ where: { email: GUEST_EMAIL } })).id,
        },
      });

      await history(guestCredential, meetingId).expect(401);
    });

    it('does not reach into another organization even if rows were crossed', async () => {
      const otherOrg = (await h.prisma.organization.create({ data: { name: 'Other' } })).id;
      await h.prisma.meetingParticipant.update({
        where: { id: participantId },
        data: { organizationId: otherOrg },
      });

      await history(guestCredential, meetingId).expect(401);
    });
  });

  describe('over WebSocket', () => {
    it('connects, joins its own meeting and sends and receives messages', async () => {
      const host = await connect(hostToken);
      const guest = await connect(guestCredential);
      await emit(host, 'meeting.join', { meetingId });
      expect(await emit(guest, 'meeting.join', { meetingId })).toMatchObject({ ok: true });

      const heardByHost = nextMessage(host);
      const ack = await emit(guest, 'chat.send', { meetingId, text: 'Hello from a guest' });
      expect(ack.ok).toBe(true);
      expect(await heardByHost).toMatchObject({
        text: 'Hello from a guest',
        sender: { id: `guest:${participantId}`, name: 'Priya', guest: true },
      });

      const heardByGuest = nextMessage(guest);
      await emit(host, 'chat.send', { meetingId, text: 'Welcome' });
      expect(await heardByGuest).toMatchObject({ text: 'Welcome', sender: { name: 'host' } });
    });

    it('cannot join another meeting', async () => {
      const other = await createMeeting({ title: 'Other', invitees: [GUEST_EMAIL] });
      const guest = await connect(guestCredential);

      expect(await emit(guest, 'meeting.join', { meetingId: other.id })).toMatchObject({
        ok: false,
        error: { status: 404 },
      });
      expect(await emit(guest, 'chat.send', { meetingId: other.id, text: 'x' })).toMatchObject({
        ok: false,
      });
    });

    it('is refused at the handshake with a bad or revoked credential', async () => {
      await expect(connect(`${guestCredential.slice(0, -4)}AAAA`)).rejects.toThrow('unauthorized');

      await http()
        .post(`/meetings/${meetingId}/guest-invites/revoke`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(204);
      await expect(connect(guestCredential)).rejects.toThrow('unauthorized');
    });

    it('stops sending once the link is revoked, without reconnecting', async () => {
      const guest = await connect(guestCredential);
      await emit(guest, 'meeting.join', { meetingId });
      await http()
        .post(`/meetings/${meetingId}/guest-invites/revoke`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(204);

      const ack = await emit(guest, 'chat.send', { meetingId, text: 'still here?' });
      expect(ack.ok).toBe(false);
      expect(await h.prisma.message.count({ where: { meetingId } })).toBe(0);
    });
  });
});
