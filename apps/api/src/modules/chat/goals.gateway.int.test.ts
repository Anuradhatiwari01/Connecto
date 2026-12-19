import type { AddressInfo } from 'node:net';

import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { WEBSOCKET_PATH } from '../../realtime';
import { helpers, useApp } from '../../testing/meeting-harness';

const GUEST_EMAIL = 'guest@example.com';

interface Goal {
  id: string;
  title: string;
  status: string;
}

describe('goal updates over WebSocket (integration)', () => {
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
  const hear = (socket: Socket) =>
    new Promise<Goal>((resolve) => socket.once('goal.changed', resolve));
  /** Resolves true if no goal event arrives in the given time. */
  const stayQuiet = (socket: Socket, ms = 400) =>
    new Promise<boolean>((resolve) => {
      const heard = () => resolve(false);
      socket.once('goal.changed', heard);
      setTimeout(() => {
        socket.off('goal.changed', heard);
        resolve(true);
      }, ms);
    });

  let meetingId: string;
  let participantId: string;
  let hostToken: string;
  let inviteeToken: string;
  beforeEach(async () => {
    const meeting = await createMeeting();
    meetingId = meeting.id;
    hostToken = await tokenFor('host', 'host');
    inviteeToken = await tokenFor('guest', 'participant');
    participantId = (
      await h.prisma.meetingParticipant.findFirstOrThrow({
        where: { meetingId, inviteEmail: GUEST_EMAIL },
      })
    ).id;
  });

  const create = (title: string) =>
    http()
      .post(`/meetings/${meetingId}/goals`)
      .set(auth(hostToken))
      .send({ participantId, title })
      .expect(201);

  it('tells the participant, and every open tab of the host, when a goal is set', async () => {
    const participant = await connect(inviteeToken);
    const hostTab1 = await connect(hostToken);
    const hostTab2 = await connect(hostToken);
    const heard = Promise.all([hear(participant), hear(hostTab1), hear(hostTab2)]);

    const created = (await create('Walk every day')).body as Goal;

    for (const goal of await heard) {
      expect(goal).toEqual(created);
    }
  });

  it('tells the host when the participant changes the status, and the participant when the host edits', async () => {
    const created = (await create('Walk every day')).body as Goal;
    const participant = await connect(inviteeToken);
    const host = await connect(hostToken);

    const hostHears = hear(host);
    await http()
      .patch(`/goals/${created.id}`)
      .set(auth(inviteeToken))
      .send({ status: 'done' })
      .expect(200);
    expect(await hostHears).toMatchObject({ id: created.id, status: 'done' });

    const participantHears = hear(participant);
    await http()
      .patch(`/goals/${created.id}`)
      .set(auth(hostToken))
      .send({ title: 'Walk twice a day' })
      .expect(200);
    expect(await participantHears).toMatchObject({ id: created.id, title: 'Walk twice a day' });
  });

  it('tells nobody else, and nobody when nothing changed', async () => {
    const stranger = await connect(await tokenFor('stranger', 'participant'));
    const otherHost = await connect(await tokenFor('host2', 'host'));
    const host = await connect(hostToken);
    // Listen before the goal is made, or an early event would be missed and the test would pass for nothing.
    const quietStranger = stayQuiet(stranger, 600);
    const quietOtherHost = stayQuiet(otherHost, 600);
    const hostHears = hear(host);
    const created = (await create('Walk every day')).body as Goal;
    await hostHears;

    expect(await quietStranger).toBe(true);
    expect(await quietOtherHost).toBe(true);

    const quiet = stayQuiet(host);
    await http()
      .patch(`/goals/${created.id}`)
      .set(auth(hostToken))
      .send({ status: 'not_started' })
      .expect(200);
    expect(await quiet).toBe(true);
  });

  it('does not tell a guest who joined by invite link', async () => {
    const link = await http()
      .post(`/meetings/${meetingId}/guest-invites`)
      .set(auth(hostToken))
      .send({ email: GUEST_EMAIL })
      .expect(200);
    const joined = await http()
      .post('/meetings/join/guest')
      .send({ token: link.body.token, name: 'Priya' })
      .expect(200);
    const guest = await connect(joined.body.guestToken as string);

    const quiet = stayQuiet(guest, 600);
    await create('Walk every day');

    expect(await quiet).toBe(true);
  });
});
