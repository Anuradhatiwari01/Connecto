import type { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';

import type { AppEnv } from '../../config';
import {
  GUEST_CREDENTIAL_TTL_SECONDS,
  GuestCredentialService,
  isGuestToken,
} from './guest-credential.service';
import { InvalidTokenError } from './jwt-verifier.service';

const SECRET = 's'.repeat(32);
const key = (secret: string) => new TextEncoder().encode(secret);
const service = (secret = SECRET) =>
  new GuestCredentialService({ get: () => secret } as unknown as ConfigService<AppEnv, true>);

const ids = { participantId: 'participant-1', meetingId: 'meeting-1' };

/** A credential built by hand, to try what the service must refuse. */
function forge(
  options: {
    secret?: string;
    audience?: string;
    issuer?: string;
    kind?: string;
    expiresIn?: number;
    alg?: string;
  } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ mid: ids.meetingId, kind: options.kind ?? 'guest' })
    .setProtectedHeader({ alg: options.alg ?? 'HS256' })
    .setSubject(ids.participantId)
    .setIssuer(options.issuer ?? 'connecto-api')
    .setAudience(options.audience ?? 'connecto-guest')
    .setIssuedAt(now)
    .setExpirationTime(now + (options.expiresIn ?? 300))
    .sign(key(options.secret ?? SECRET));
}

describe('GuestCredentialService', () => {
  it('issues a credential that names the invitee and the meeting, and nothing else', async () => {
    const { token, expiresAt } = await service().issue(ids);

    const claims = await service().verify(token);
    expect(claims).toEqual({ ...ids, expiresAt });
    const payload = JSON.parse(Buffer.from(token.split('.')[1] as string, 'base64url').toString());
    expect(Object.keys(payload).sort()).toEqual(
      ['aud', 'exp', 'iat', 'iss', 'kind', 'mid', 'sub'].sort(),
    );
  });

  it('lives for the guest session time', async () => {
    const before = Date.now();
    const { expiresAt } = await service().issue(ids);

    const seconds = (expiresAt.getTime() - before) / 1000;
    expect(seconds).toBeGreaterThan(GUEST_CREDENTIAL_TTL_SECONDS - 2);
    expect(seconds).toBeLessThanOrEqual(GUEST_CREDENTIAL_TTL_SECONDS + 1);
  });

  it.each([
    ['signed with another secret', () => forge({ secret: 'x'.repeat(32) })],
    ['for another audience', () => forge({ audience: 'connecto-api' })],
    ['from another issuer', () => forge({ issuer: 'https://idp.example.com/' })],
    ['not marked as a guest credential', () => forge({ kind: 'member' })],
    ['expired', () => forge({ expiresIn: -60 })],
    ['signed with another algorithm', () => forge({ alg: 'HS512' })],
  ])('refuses one that is %s', async (_label, make) => {
    await expect(service().verify(await make())).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it.each(['', 'not-a-token', 'a.b.c', 'a.b'])('refuses %j', async (token) => {
    await expect(service().verify(token)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('refuses a tampered credential', async () => {
    const { token } = await service().issue(ids);
    const [header, payload, signature] = token.split('.') as [string, string, string];
    const changed = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), mid: 'other' }),
    ).toString('base64url');

    await expect(service().verify(`${header}.${changed}.${signature}`)).rejects.toBeInstanceOf(
      InvalidTokenError,
    );
  });

  it('never accepts a credential signed with a different secret, so a rotation ends sessions', async () => {
    const { token } = await service('a'.repeat(32)).issue(ids);

    await expect(service('b'.repeat(32)).verify(token)).rejects.toBeInstanceOf(InvalidTokenError);
  });
});

describe('isGuestToken', () => {
  it('recognises a guest credential by its algorithm, and not a member token', async () => {
    const { token } = await service().issue(ids);
    const member = `${Buffer.from('{"alg":"RS256","kid":"k"}').toString('base64url')}.e30.sig`;

    expect(isGuestToken(token)).toBe(true);
    expect(isGuestToken(member)).toBe(false);
  });

  it.each(['', 'garbage', 'a.b.c', 'Bearer x'])('is false for %j', (token) => {
    expect(isGuestToken(token)).toBe(false);
  });
});
