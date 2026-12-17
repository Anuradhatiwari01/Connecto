import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ConfigService } from '@nestjs/config';
import { jwtVerify } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { AppEnv } from '../../config';
import { LivekitRoomService, RoomControlUnavailableError } from './livekit-room.service';

const MEETING_ID = '0192f6a0-0000-7000-8000-000000000001';
const ROOM = `meeting-${MEETING_ID}`;
const IDENTITY = '0192f6a0-0000-7000-8000-000000000002';
const KEY = 'APItestkey';
const SECRET = 'x'.repeat(40);

interface Seen {
  path: string;
  authorization: string | undefined;
  body: string;
}

describe('LivekitRoomService', () => {
  let server: Server;
  let url: string;
  let seen: Seen[];
  let respond: (status: number, body: object) => void;
  let nextReply: { status: number; body: object; delayMs?: number };
  let queuedReplies: (typeof nextReply)[];

  const service = (livekitUrl: string) =>
    new LivekitRoomService({
      get: (name: string) =>
        ({ LIVEKIT_URL: livekitUrl, LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET })[name],
    } as unknown as ConfigService<AppEnv, true>);

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        seen.push({
          path: req.url ?? '',
          authorization: req.headers.authorization,
          body: Buffer.concat(chunks).toString(),
        });
        const reply = queuedReplies.shift() ?? nextReply;
        setTimeout(() => {
          res.writeHead(reply.status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(reply.body));
        }, reply.delayMs ?? 0);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
    respond = (status, body) => {
      nextReply = { status, body };
    };
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    seen = [];
    queuedReplies = [];
    respond(200, {});
  });

  it('asks the server to delete the meeting room, over http, signed with room admin rights', async () => {
    await service(url).closeRoom(MEETING_ID);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.path).toBe('/twirp/livekit.RoomService/DeleteRoom');
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ room: `meeting-${MEETING_ID}` });

    const token = seen[0]?.authorization?.replace(/^Bearer /, '') ?? '';
    const { payload } = await jwtVerify(token, new TextEncoder().encode(SECRET), { issuer: KEY });
    expect(payload).toMatchObject({ video: { roomCreate: true } });
  });

  it('treats a room that does not exist as already closed', async () => {
    respond(404, { code: 'not_found', msg: 'requested room does not exist' });

    await expect(service(url).closeRoom(MEETING_ID)).resolves.toBeUndefined();
  });

  it.each([
    [500, { code: 'internal', msg: 'boom' }],
    [401, { code: 'unauthenticated', msg: 'invalid token' }],
    [503, { code: 'unavailable', msg: 'down' }],
  ])('reports the media server as unavailable for a %i reply', async (status, body) => {
    respond(status, body);

    await expect(service(url).closeRoom(MEETING_ID)).rejects.toBeInstanceOf(
      RoomControlUnavailableError,
    );
  });

  it('reports unavailable when nothing is listening', async () => {
    await expect(service('ws://127.0.0.1:9').closeRoom(MEETING_ID)).rejects.toBeInstanceOf(
      RoomControlUnavailableError,
    );
  });

  it('refuses an id that is not a meeting id, so it cannot name an arbitrary room', async () => {
    await expect(service(url).closeRoom('lobby')).rejects.toThrow('UUID');
    expect(seen).toHaveLength(0);
  });

  it('mutes the microphone track the person publishes', async () => {
    queuedReplies.push({
      status: 200,
      body: { identity: IDENTITY, tracks: [{ sid: 'TR_mic', source: 'MICROPHONE' }] },
    });

    await service(url).muteMicrophone(MEETING_ID, IDENTITY);

    expect(seen.map((r) => r.path)).toEqual([
      '/twirp/livekit.RoomService/GetParticipant',
      '/twirp/livekit.RoomService/MutePublishedTrack',
    ]);
    expect(JSON.parse(seen[1]?.body ?? '{}')).toEqual({
      room: ROOM,
      identity: IDENTITY,
      trackSid: 'TR_mic',
      muted: true,
    });
  });

  it('does nothing when the person has no microphone published', async () => {
    queuedReplies.push({ status: 200, body: { identity: IDENTITY, tracks: [] } });

    await service(url).muteMicrophone(MEETING_ID, IDENTITY);

    expect(seen).toHaveLength(1);
  });

  it('sends a camera-off request only to that person, on its own topic', async () => {
    await service(url).requestCameraOff(MEETING_ID, IDENTITY);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.path).toBe('/twirp/livekit.RoomService/SendData');
    expect(JSON.parse(seen[0]?.body ?? '{}')).toMatchObject({
      room: ROOM,
      topic: 'host.camera-off-request',
      destinationIdentities: [IDENTITY],
    });
  });

  it('removes the person from the room', async () => {
    await service(url).removeParticipant(MEETING_ID, IDENTITY);

    expect(seen[0]?.path).toBe('/twirp/livekit.RoomService/RemoveParticipant');
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ room: ROOM, identity: IDENTITY });
  });

  it('treats a person who is not in the room as already removed', async () => {
    respond(404, { code: 'not_found', msg: 'participant does not exist' });

    await expect(service(url).removeParticipant(MEETING_ID, IDENTITY)).resolves.toBeUndefined();
  });
});
