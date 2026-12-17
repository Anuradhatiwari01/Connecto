import type { AddressInfo } from 'node:net';

import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { WEBSOCKET_PATH } from '../../realtime';
import { helpers, useApp } from '../../testing/meeting-harness';
import { ChatGateway } from './chat.gateway';

// Runs before the imports below load the config, which reads the environment once.
vi.hoisted(() => {
  process.env.FEATURE_WAITING_ROOM = 'true';
});
afterAll(() => {
  delete process.env.FEATURE_WAITING_ROOM;
});

interface Ack {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: { status: number; message: string };
}

const GUEST_EMAIL = 'guest@example.com';

describe('the waiting room over WebSocket (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, createMeeting, join } = helpers(h);

  let url: string;
  beforeAll(async () => {
    await h.app.listen(0, '127.0.0.1');
    h.app.get(ChatGateway).waitingGraceMs = 150;
    url = `http://127.0.0.1:${(h.app.getHttpServer().address() as AddressInfo).port}`;
  });

  const open: Socket[] = [];
  afterEach(() => {
    for (const socket of open.splice(0)) socket.close();
  });
  function connect(token: string): Promise<Socket> {
    const socket = io(url, {
      path: WEBSOCKET_PATH,
      transports: ['websocket'],
      reconnection: false,
      auth: { token },
    });
    open.push(socket);
    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (error) => reject(error));
    });
  }
  const emit = (socket: Socket, event: string, body?: unknown): Promise<Ack> =>
    socket.timeout(5000).emitWithAck(event, body) as Promise<Ack>;
  const hear = <T = Record<string, unknown>>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));
  /** Resolves true if the event does not arrive in the given time. */
  const stayQuiet = (socket: Socket, event: string, ms = 400) =>
    new Promise<boolean>((resolve) => {
      const heard = () => resolve(false);
      socket.once(event, heard);
      setTimeout(() => {
        socket.off(event, heard);
        resolve(true);
      }, ms);
    });
  const until = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 40; i += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Timed out waiting for the change');
  };

  let meetingId: string;
  let joinCode: string;
  let hostToken: string;
  let inviteeToken: string;
  beforeEach(async () => {
    ({ id: meetingId, joinCode } = await createMeeting({ waitingRoomEnabled: true }));
    hostToken = await tokenFor('host', 'host');
    inviteeToken = await tokenFor('guest', 'participant');
  });

  const entry = () =>
    h.prisma.meetingParticipant.findFirstOrThrow({
      where: { meetingId, inviteEmail: GUEST_EMAIL },
    });
  const decide = (verb: 'admit' | 'deny', participantId: string) =>
    http().post(`/meetings/${meetingId}/waiting/${participantId}/${verb}`).set(auth(hostToken));
  async function watching() {
    const socket = await connect(hostToken);
    expect(await emit(socket, 'waiting.watch', { meetingId })).toMatchObject({ ok: true });
    return socket;
  }

  describe('the host listening', () => {
    it('is told once when someone starts waiting', async () => {
      const host = await watching();

      const told = hear(host, 'waiting.joined');
      await join(inviteeToken, joinCode).expect(202);

      expect(await told).toEqual({
        meetingId,
        participantId: (await entry()).id,
        name: 'guest',
        guest: false,
        waitingSince: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
      // Trying again does not announce them again.
      const again = stayQuiet(host, 'waiting.joined');
      await join(inviteeToken, joinCode).expect(202);
      expect(await again).toBe(true);
    });

    it('is told when the host decides elsewhere (another tab), with the outcome', async () => {
      const host = await watching();
      await join(inviteeToken, joinCode).expect(202);
      const participantId = (await entry()).id;

      const admitted = hear(host, 'waiting.left');
      await decide('admit', participantId).expect(204);
      expect(await admitted).toEqual({ meetingId, participantId, outcome: 'admitted' });

      // Repeating the decision says nothing more.
      const quiet = stayQuiet(host, 'waiting.left');
      await decide('admit', participantId).expect(204);
      expect(await quiet).toBe(true);
    });

    it('is told when a waiter gives up', async () => {
      const host = await watching();
      await join(inviteeToken, joinCode).expect(202);
      const participantId = (await entry()).id;
      const waiter = await connect(inviteeToken);
      expect(await emit(waiter, 'waiting.enter', { meetingId })).toMatchObject({ ok: true });

      const left = hear(host, 'waiting.left');
      waiter.close();

      expect(await left).toEqual({ meetingId, participantId, outcome: 'left' });
      expect((await entry()).admissionStatus).toBeNull();
    });

    it.each([
      ['an invitee', () => inviteeToken],
      ['a member who is not invited', () => 'stranger'],
    ])('is refused for %s: the host room is not theirs', async (_label, token) => {
      const who = token() === 'stranger' ? await tokenFor('stranger', 'participant') : token();
      const socket = await connect(who);

      expect(await emit(socket, 'waiting.watch', { meetingId })).toEqual({
        ok: false,
        error: { status: 404, message: 'Meeting not found' },
      });
      await join(inviteeToken, joinCode).expect(202);
      expect(await stayQuiet(socket, 'waiting.joined')).toBe(true);
    });

    it('is refused for another organization’s host, and for a bad request', async () => {
      const otherOrg = (await h.prisma.organization.create({ data: { name: 'Other' } })).id;
      const outsider = await connect(await tokenFor('outsider', 'host', { orgId: otherOrg }));
      const host = await connect(hostToken);

      expect(await emit(outsider, 'waiting.watch', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 404 },
      });
      expect(await emit(host, 'waiting.watch', { meetingId: 'nope' })).toMatchObject({
        ok: false,
        error: { status: 400 },
      });
      expect(await emit(host, 'waiting.watch')).toMatchObject({ ok: false });
    });
  });

  describe('the waiter listening', () => {
    it('hears that the host admitted them, and joins as usual', async () => {
      await join(inviteeToken, joinCode).expect(202);
      const waiter = await connect(inviteeToken);
      expect(await emit(waiter, 'waiting.enter', { meetingId })).toEqual({
        ok: true,
        data: { meetingId, status: 'waiting' },
      });

      const told = hear(waiter, 'waiting.admitted');
      await decide('admit', (await entry()).id).expect(204);

      expect(await told).toEqual({ meetingId });
      await join(inviteeToken, joinCode).expect(200);
    });

    it('hears that the host refused them', async () => {
      await join(inviteeToken, joinCode).expect(202);
      const waiter = await connect(inviteeToken);
      await emit(waiter, 'waiting.enter', { meetingId });

      const told = hear(waiter, 'waiting.denied');
      await decide('deny', (await entry()).id).expect(204);

      expect(await told).toEqual({ meetingId });
    });

    it('is told the answer at once when the decision came before they connected', async () => {
      await join(inviteeToken, joinCode).expect(202);
      await decide('admit', (await entry()).id).expect(204);
      const waiter = await connect(inviteeToken);

      expect(await emit(waiter, 'waiting.enter', { meetingId })).toEqual({
        ok: true,
        data: { meetingId, status: 'admitted' },
      });
    });

    it('cannot listen before asking to join, and the host is not a waiter', async () => {
      const waiter = await connect(inviteeToken);
      const host = await connect(hostToken);

      expect(await emit(waiter, 'waiting.enter', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
      expect(await emit(host, 'waiting.enter', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
    });

    it('cannot use the meeting chat while waiting', async () => {
      await join(inviteeToken, joinCode).expect(202);
      const waiter = await connect(inviteeToken);

      expect(await emit(waiter, 'meeting.join', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 403 },
      });
    });

    it('does not hear about other people’s decisions', async () => {
      const second = await createMeeting({
        waitingRoomEnabled: true,
        invitees: ['second@example.com'],
      });
      const secondToken = await tokenFor('second', 'participant');
      await join(inviteeToken, joinCode).expect(202);
      await join(secondToken, second.joinCode).expect(202);
      const waiter = await connect(inviteeToken);
      await emit(waiter, 'waiting.enter', { meetingId });
      const secondRow = await h.prisma.meetingParticipant.findFirstOrThrow({
        where: { meetingId: second.id, inviteEmail: 'second@example.com' },
      });

      const quiet = stayQuiet(waiter, 'waiting.admitted');
      await http()
        .post(`/meetings/${second.id}/waiting/${secondRow.id}/admit`)
        .set(auth(hostToken))
        .expect(204);

      expect(await quiet).toBe(true);
    });

    it('stays on the list while another connection of theirs is still open', async () => {
      await join(inviteeToken, joinCode).expect(202);
      const first = await connect(inviteeToken);
      const second = await connect(inviteeToken);
      await emit(first, 'waiting.enter', { meetingId });
      await emit(second, 'waiting.enter', { meetingId });

      first.close();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect((await entry()).admissionStatus).toBe('waiting');

      second.close();
      await until(async () => (await entry()).admissionStatus === null);
    });

    it('keeps its place in line when the connection comes back in time', async () => {
      const host = await watching();
      await join(inviteeToken, joinCode).expect(202);
      const before = await entry();
      const waiter = await connect(inviteeToken);
      await emit(waiter, 'waiting.enter', { meetingId });

      waiter.close();
      const back = await connect(inviteeToken);
      expect(await emit(back, 'waiting.enter', { meetingId })).toEqual({
        ok: true,
        data: { meetingId, status: 'waiting' },
      });

      const quiet = stayQuiet(host, 'waiting.left', 500);
      expect(await quiet).toBe(true);
      const after = await entry();
      expect(after.admissionStatus).toBe('waiting');
      expect(after.waitingSince).toEqual(before.waitingSince);
    });

    it('can give up explicitly, and waits again after asking to join again', async () => {
      const host = await watching();
      await join(inviteeToken, joinCode).expect(202);
      const waiter = await connect(inviteeToken);
      await emit(waiter, 'waiting.enter', { meetingId });

      const left = hear(host, 'waiting.left');
      expect(await emit(waiter, 'waiting.leave', { meetingId })).toMatchObject({ ok: true });
      expect(await left).toMatchObject({ outcome: 'left' });

      const again = hear(host, 'waiting.joined');
      await join(inviteeToken, joinCode).expect(202);
      await again;
    });
  });

  describe('a guest', () => {
    it('listens with its credential and hears the decision', async () => {
      const link = await http()
        .post(`/meetings/${meetingId}/guest-invites`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(200);
      const host = await watching();

      const told = hear<{ name: string; guest: boolean }>(host, 'waiting.joined');
      const waiting = await http()
        .post('/meetings/join/guest')
        .send({ token: link.body.token, name: 'Priya' })
        .expect(202);
      expect(await told).toMatchObject({ name: 'Priya', guest: true });

      const guest = await connect(waiting.body.guestToken);
      expect(await emit(guest, 'waiting.enter', { meetingId })).toMatchObject({
        ok: true,
        data: { status: 'waiting' },
      });
      const admitted = hear(guest, 'waiting.admitted');
      await decide('admit', waiting.body.participantId).expect(204);
      await admitted;

      await http()
        .post('/meetings/join/guest')
        .send({ token: link.body.token, name: 'Priya' })
        .expect(200);
    });

    it('is not told anything about the host’s list', async () => {
      const link = await http()
        .post(`/meetings/${meetingId}/guest-invites`)
        .set(auth(hostToken))
        .send({ email: GUEST_EMAIL })
        .expect(200);
      const waiting = await http()
        .post('/meetings/join/guest')
        .send({ token: link.body.token, name: 'Priya' })
        .expect(202);
      const guest = await connect(waiting.body.guestToken);

      expect(await emit(guest, 'waiting.watch', { meetingId })).toMatchObject({
        ok: false,
        error: { status: 404 },
      });
    });
  });
});
