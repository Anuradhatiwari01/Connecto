import { randomBytes } from 'node:crypto';

import type { ConfigService } from '@nestjs/config';
import { jwtVerify, type JWTPayload } from 'jose';
import { beforeEach, describe, expect, it } from 'vitest';

import type { AppEnv } from '../../config';
import { LivekitTokenService, type MediaRole } from './livekit-token.service';

const MEETING_ID = '0192f6a0-0000-7000-8000-000000000001';

// Credentials exist only for this run, so none is stored in the repository.
const apiKey = `API${randomBytes(6).toString('hex')}`;
const apiSecret = randomBytes(32).toString('hex');

function serviceWith(ttl = 300) {
  const values: Record<string, string | number> = {
    LIVEKIT_URL: 'wss://media.example.com',
    LIVEKIT_API_KEY: apiKey,
    LIVEKIT_API_SECRET: apiSecret,
    LIVEKIT_TOKEN_TTL_SECONDS: ttl,
  };
  return new LivekitTokenService({ get: (key: string) => values[key] } as unknown as ConfigService<
    AppEnv,
    true
  >);
}

interface LivekitClaims extends JWTPayload {
  name?: string;
  metadata?: string;
  video?: Record<string, unknown>;
}

/** Verifies the signature as LiveKit would, then returns the claims. */
async function decode(token: string, secret = apiSecret): Promise<LivekitClaims> {
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
    issuer: apiKey,
    algorithms: ['HS256'],
  });
  return payload as LivekitClaims;
}

describe('LivekitTokenService', () => {
  let service: LivekitTokenService;

  beforeEach(() => {
    service = serviceWith();
  });

  const request = (role: MediaRole = 'participant') => ({
    meetingId: MEETING_ID,
    identity: 'user-123',
    name: 'Asha Rao',
    role,
  });

  it('signs with the configured key and secret, and only those', async () => {
    const { token } = await service.issueRoomToken(request());

    await expect(decode(token)).resolves.toMatchObject({ iss: apiKey });
    await expect(decode(token, randomBytes(32).toString('hex'))).rejects.toThrow();
  });

  it('carries the identity and display name', async () => {
    const claims = await decode((await service.issueRoomToken(request())).token);

    expect(claims.sub).toBe('user-123');
    expect(claims.name).toBe('Asha Rao');
  });

  it('is limited to the single room derived from the meeting', async () => {
    const result = await service.issueRoomToken(request());
    const claims = await decode(result.token);

    expect(result.roomName).toBe(`meeting-${MEETING_ID}`);
    expect(claims.video).toMatchObject({ room: `meeting-${MEETING_ID}`, roomJoin: true });
    // No wildcard, no list of rooms, no way to create or list rooms.
    expect(claims.video).not.toHaveProperty('roomCreate');
    expect(claims.video).not.toHaveProperty('roomList');
    expect(claims.video).not.toHaveProperty('roomRecord');
  });

  it('gives different meetings different rooms', async () => {
    const other = await service.issueRoomToken({
      ...request(),
      meetingId: '0192f6a0-0000-7000-8000-000000000002',
    });
    const claims = await decode(other.token);

    expect(claims.video?.room).toBe('meeting-0192f6a0-0000-7000-8000-000000000002');
  });

  it('expires after the configured lifetime, five minutes by default', async () => {
    const before = Math.floor(Date.now() / 1000);
    const result = await service.issueRoomToken(request());
    const claims = await decode(result.token);

    expect(claims.exp).toBeDefined();
    expect((claims.exp as number) - before).toBeGreaterThanOrEqual(300);
    expect((claims.exp as number) - before).toBeLessThanOrEqual(302);
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now() + 299_000);
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 301_000);
  });

  it('honours a custom lifetime', async () => {
    const before = Math.floor(Date.now() / 1000);
    const claims = await decode((await serviceWith(90).issueRoomToken(request())).token);

    expect((claims.exp as number) - before).toBeGreaterThanOrEqual(90);
    expect((claims.exp as number) - before).toBeLessThanOrEqual(92);
  });

  it('is already expired once its lifetime has passed', async () => {
    const { token } = await serviceWith(30).issueRoomToken(request());
    const future = new Date(Date.now() + 31_000);

    await expect(
      jwtVerify(token, new TextEncoder().encode(apiSecret), { currentDate: future }),
    ).rejects.toThrow(/exp/);
  });

  it('returns the URL clients connect to', async () => {
    expect((await service.issueRoomToken(request())).url).toBe('wss://media.example.com');
  });

  describe('rights by role', () => {
    it('lets a host publish, subscribe and administer the room', async () => {
      const claims = await decode((await service.issueRoomToken(request('host'))).token);

      expect(claims.video).toMatchObject({
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        roomAdmin: true,
      });
    });

    it('lets a participant publish and subscribe but not administer', async () => {
      const claims = await decode((await service.issueRoomToken(request('participant'))).token);

      expect(claims.video).toMatchObject({ canPublish: true, canSubscribe: true });
      expect(claims.video?.roomAdmin).not.toBe(true);
    });

    it('lets an observer subscribe only', async () => {
      const claims = await decode((await service.issueRoomToken(request('observer'))).token);

      expect(claims.video).toMatchObject({
        canSubscribe: true,
        canPublish: false,
        canPublishData: false,
      });
      expect(claims.video?.roomAdmin).not.toBe(true);
    });

    it.each(['host', 'participant', 'observer'] as const)(
      'records only the role in the metadata other participants can read (%s)',
      async (role) => {
        const claims = await decode((await service.issueRoomToken(request(role))).token);
        expect(JSON.parse(claims.metadata ?? '{}')).toEqual({ role });
      },
    );
  });

  it('refuses a room that is not a meeting id', async () => {
    await expect(
      service.issueRoomToken({ ...request(), meetingId: 'k3mq-x7dp-2wzn-hb4a' }),
    ).rejects.toThrow('UUID');
  });

  it('never puts the secret into the token or the result', async () => {
    const result = await service.issueRoomToken(request('host'));

    expect(JSON.stringify(result)).not.toContain(apiSecret);
    expect(Buffer.from(result.token.split('.')[1] ?? '', 'base64url').toString()).not.toContain(
      apiSecret,
    );
  });
});
