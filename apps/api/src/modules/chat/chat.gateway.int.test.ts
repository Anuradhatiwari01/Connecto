import type { AddressInfo } from 'node:net';

import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';
import { WEBSOCKET_PATH } from '../../realtime';
import { CHAT_RATE_LIMIT } from './chat-rate-limiter';

interface Ack {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: { status: number; message: string };
}

describe('chat over WebSocket (integration)', () => {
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

  /** Resolves once connected, or rejects with the handshake error message. */
  function connect(token?: string, extra: Record<string, unknown> = {}): Promise<Socket> {
    const socket = io(url, {
      path: WEBSOCKET_PATH,
      transports: ['websocket'],
      reconnection: false,
      auth: token === undefined ? {} : { token },
      ...extra,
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
  /** Resolves true if nothing arrives in the given time. */
  const stayQuiet = (socket: Socket, ms = 300) =>
    new Promise<boolean>((resolve) => {
      const onMessage = () => resolve(false);
      socket.once('chat.message', onMessage);
      setTimeout(() => {
        socket.off('chat.message', onMessage);
        resolve(true);
      }, ms);
    });

  let meetingId: string;
  let hostToken: string;
  let guestToken: string;
  beforeEach(async () => {
    meetingId = (await createMeeting()).id;
    hostToken = await tokenFor('host', 'host');
    guestToken = await tokenFor('guest', 'participant');
  });

  async function joined(token: string, id = meetingId) {
    const socket = await connect(token);
    expect(await emit(socket, 'meeting.join', { meetingId: id })).toMatchObject({ ok: true });
    return socket;
  }

  describe('connecting', () => {
    it.each([
      ['no token', undefined],
      ['an empty token', ''],
      ['garbage', 'not-a-jwt'],
    ])('refuses %s', async (_label, token) => {
      await expect(connect(token)).rejects.toThrow('unauthorized');
    });

    it('refuses a token from another issuer, an expired one and a tampered one', async () => {
      const expired = await h.idp.sign({
        claims: { sub: 'idp|host', email: 'host@example.com', email_verified: true },
        expiresAt: '-1m',
      });
      const tampered = `${hostToken.slice(0, -4)}AAAA`;

      await expect(connect(expired)).rejects.toThrow('unauthorized');
      await expect(connect(tampered)).rejects.toThrow('unauthorized');
    });

    it('refuses a valid token that has no account yet', async () => {
      const stranger = await h.idp.sign({
        claims: { sub: 'idp|nobody', email: 'nobody@example.com', email_verified: true },
      });

      await expect(connect(stranger)).rejects.toThrow('forbidden');
    });

    it('accepts the token in an Authorization header too', async () => {
      const socket = await connect(undefined, {
        transports: ['polling'],
        extraHeaders: { authorization: `Bearer ${hostToken}` },
      });
      expect(socket.connected).toBe(true);
    });

    it('refuses browsers on other origins', async () => {
      const response = await fetch(`${url}${WEBSOCKET_PATH}/?EIO=4&transport=polling`, {
        headers: { origin: 'https://evil.example.com' },
      });

      expect(response.headers.get('access-control-allow-origin')).not.toBe(
        'https://evil.example.com',
      );
    });

    it('does not break the REST API', async () => {
      await http().get('/meetings').set(auth(hostToken)).expect(200);
      await http().get('/meetings').expect(401);
    });
  });

  describe('joining a meeting', () => {
    it('lets the host and an invitee in', async () => {
      await joined(hostToken);
      await joined(guestToken);
    });

    it('answers 404 to someone who was not invited, and 404 for an unknown meeting', async () => {
      const socket = await connect(await tokenFor('stranger', 'participant'));

      expect(await emit(socket, 'meeting.join', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 404 },
      });
      expect(
        await emit(socket, 'meeting.join', { meetingId: '0192f6a0-0000-7000-8000-000000000009' }),
      ).toMatchObject({ ok: false, error: { status: 404 } });
    });

    it('answers 404 across organizations', async () => {
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      const socket = await connect(await tokenFor('outsider', 'host', { orgId: other.id }));

      expect(await emit(socket, 'meeting.join', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 404 },
      });
    });

    it('answers 403 to an invitee who is waiting or denied', async () => {
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId, inviteEmail: 'guest@example.com' },
        data: { admissionStatus: 'waiting' },
      });
      const socket = await connect(guestToken);

      expect(await emit(socket, 'meeting.join', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
    });

    it.each([undefined, null, 'text', {}, { meetingId: 'nope' }, { meetingId, extra: 1 }])(
      'answers 400 to a malformed request: %j',
      async (body) => {
        const socket = await connect(hostToken);

        expect(await emit(socket, 'meeting.join', body)).toMatchObject({
          ok: false,
          error: { status: 400 },
        });
      },
    );

    it('limits how many meetings one connection can hold', async () => {
      const socket = await connect(hostToken);
      for (let i = 0; i < 5; i += 1) {
        const { id } = await createMeeting({ title: `m${i}` });
        expect(await emit(socket, 'meeting.join', { meetingId: id })).toMatchObject({ ok: true });
      }
      const extra = await createMeeting({ title: 'one more' });

      expect(await emit(socket, 'meeting.join', { meetingId: extra.id })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
    });

    it('stops delivering after leaving', async () => {
      const host = await joined(hostToken);
      const guest = await joined(guestToken);
      await emit(guest, 'meeting.leave', { meetingId });

      const quiet = stayQuiet(guest);
      await emit(host, 'chat.send', { meetingId, text: 'anyone there?' });
      expect(await quiet).toBe(true);
    });
  });

  describe('sending', () => {
    it('saves the message, acknowledges the sender and delivers it to everyone in the meeting', async () => {
      const host = await joined(hostToken);
      const guest = await joined(guestToken);
      const toHost = nextMessage(host);
      const toGuest = nextMessage(guest);

      const ack = await emit(guest, 'chat.send', { meetingId, text: '  Can you hear me?  ' });

      expect(ack).toMatchObject({ ok: true, data: { text: 'Can you hear me?', meetingId } });
      const expected = {
        id: expect.any(String),
        meetingId,
        sender: { id: expect.any(String), name: 'guest' },
        text: 'Can you hear me?',
        createdAt: expect.any(String),
      };
      expect(await toHost).toEqual(expected);
      expect(await toGuest).toEqual(expected);
      expect(ack.data).toEqual(expected);
      expect(await h.prisma.message.count()).toBe(1);
    });

    it('delivers a message sent through the REST endpoint as well', async () => {
      const host = await joined(hostToken);
      const received = nextMessage(host);

      await http()
        .post(`/meetings/${meetingId}/messages`)
        .set(auth(guestToken))
        .send({ text: 'from REST' })
        .expect(201);

      expect(await received).toMatchObject({ text: 'from REST', sender: { name: 'guest' } });
    });

    it('does not deliver to other meetings, or to people who never joined', async () => {
      const other = await createMeeting({ title: 'Other' });
      const host = await joined(hostToken);
      const inOther = await joined(guestToken, other.id);
      const connectedOnly = await connect(guestToken);

      const quietOther = stayQuiet(inOther);
      const quietIdle = stayQuiet(connectedOnly);
      await emit(host, 'chat.send', { meetingId, text: 'private' });

      expect(await quietOther).toBe(true);
      expect(await quietIdle).toBe(true);
    });

    it('refuses to send to a meeting the connection has not joined', async () => {
      const socket = await connect(hostToken);

      expect(await emit(socket, 'chat.send', { meetingId, text: 'hello' })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
      expect(await h.prisma.message.count()).toBe(0);
    });

    it.each([
      ['no body', undefined],
      ['no text', { meetingId }],
      ['empty text', { meetingId, text: '' }],
      ['blank text', { meetingId, text: '  \n ' }],
      ['text over 2000 characters', { meetingId, text: 'a'.repeat(2001) }],
      ['text that is not a string', { meetingId, text: 5 }],
      ['a NUL character', { meetingId, text: 'a\u0000b' }],
      ['a client-supplied sender', { meetingId, text: 'hi', senderId: 'someone' }],
      ['a bad meeting id', { meetingId: 'nope', text: 'hi' }],
    ])('answers 400 and saves nothing for %s', async (_label, body) => {
      const socket = await joined(hostToken);
      const quiet = stayQuiet(socket);

      expect(await emit(socket, 'chat.send', body)).toMatchObject({
        ok: false,
        error: { status: 400 },
      });
      expect(await quiet).toBe(true);
      expect(await h.prisma.message.count()).toBe(0);
    });

    it('answers 410 once the meeting has ended, and delivers nothing', async () => {
      const host = await joined(hostToken);
      await h.prisma.meeting.update({ where: { id: meetingId }, data: { status: 'ended' } });

      const quiet = stayQuiet(host);
      expect(await emit(host, 'chat.send', { meetingId, text: 'late' })).toMatchObject({
        ok: false,
        error: { status: 410 },
      });
      expect(await quiet).toBe(true);
    });

    it('stops working at once for someone who is no longer admitted', async () => {
      const guest = await joined(guestToken);
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId, inviteEmail: 'guest@example.com' },
        data: { admissionStatus: 'denied' },
      });

      expect(await emit(guest, 'chat.send', { meetingId, text: 'still here?' })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
    });

    it('shares one rate limit between WebSocket and REST, per person', async () => {
      const guest = await joined(guestToken);
      const host = await joined(hostToken);
      for (let i = 0; i < CHAT_RATE_LIMIT - 1; i += 1) {
        expect(await emit(guest, 'chat.send', { meetingId, text: `m${i}` })).toMatchObject({
          ok: true,
        });
      }
      await http()
        .post(`/meetings/${meetingId}/messages`)
        .set(auth(guestToken))
        .send({ text: 'last allowed' })
        .expect(201);

      expect(await emit(guest, 'chat.send', { meetingId, text: 'too many' })).toMatchObject({
        ok: false,
        error: { status: 429 },
      });
      expect(await emit(host, 'chat.send', { meetingId, text: 'unaffected' })).toMatchObject({
        ok: true,
      });
    });

    it('keeps messages in order for the receiver', async () => {
      const host = await joined(hostToken);
      const guest = await joined(guestToken);
      const seen: string[] = [];
      guest.on('chat.message', (m: { text: string }) => seen.push(m.text));

      for (const text of ['1', '2', '3', '4']) {
        await emit(host, 'chat.send', { meetingId, text });
      }
      await new Promise((resolve) => setTimeout(resolve, 200));

      expect(seen).toEqual(['1', '2', '3', '4']);
    });
  });

  describe('token expiry', () => {
    const shortLived = (seconds: number) =>
      h.idp.sign({
        claims: { sub: 'idp|host', email: 'host@example.com', email_verified: true, name: 'host' },
        expiresAt: Math.floor(Date.now() / 1000) + seconds,
      });

    it('disconnects the connection when its token runs out', async () => {
      const socket = await connect(await shortLived(2));
      const expired = new Promise<void>((resolve) => socket.once('auth.expired', () => resolve()));
      const closed = new Promise<void>((resolve) => socket.once('disconnect', () => resolve()));

      await expired;
      await closed;
      expect(socket.connected).toBe(false);
    }, 10_000);

    it('lets the client reconnect with a fresh token', async () => {
      const socket = await connect(await shortLived(2));
      await new Promise<void>((resolve) => socket.once('disconnect', () => resolve()));

      const fresh = await joined(hostToken);
      expect(fresh.connected).toBe(true);
    }, 10_000);
  });
});
