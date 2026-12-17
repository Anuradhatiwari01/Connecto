import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { decodeProtectedHeader, jwtVerify, SignJWT } from 'jose';

import type { AppEnv } from '../../config';
import type { GuestClaims } from './guest-principal';
import { InvalidTokenError } from './jwt-verifier.service';

/** A guest's session. They get a fresh one each time they join, so a long call needs no refresh. */
export const GUEST_CREDENTIAL_TTL_SECONDS = 2 * 60 * 60;

const ISSUER = 'connecto-api';
const AUDIENCE = 'connecto-guest';
const ALGORITHM = 'HS256';
const CLOCK_TOLERANCE_SECONDS = 5;

/**
 * Whether a bearer token is shaped like a guest credential. Member tokens come from the identity
 * provider and are asymmetric, so the algorithm alone tells them apart. It decides only which
 * verifier looks at the token; the verifier still checks everything.
 */
export function isGuestToken(token: string): boolean {
  try {
    return decodeProtectedHeader(token).alg === ALGORITHM;
  } catch {
    return false;
  }
}

/**
 * Signs and verifies the short-lived credential a guest holds after joining. It carries the
 * invitee and the meeting and nothing else, never the invite token. Only routes marked
 * @AllowGuest() accept it, and even there it is checked against the database on every request.
 */
@Injectable()
export class GuestCredentialService {
  private readonly key: Uint8Array;

  constructor(config: ConfigService<AppEnv, true>) {
    this.key = new TextEncoder().encode(config.get('GUEST_TOKEN_SECRET', { infer: true }));
  }

  async issue(claims: {
    participantId: string;
    meetingId: string;
  }): Promise<{ token: string; expiresAt: Date }> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + GUEST_CREDENTIAL_TTL_SECONDS;
    const token = await new SignJWT({ mid: claims.meetingId, kind: 'guest' })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(claims.participantId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  async verify(token: string): Promise<GuestClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: [ALGORITHM],
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        requiredClaims: ['sub', 'exp', 'mid'],
      });
      if (
        payload.kind !== 'guest' ||
        typeof payload.sub !== 'string' ||
        typeof payload.mid !== 'string' ||
        typeof payload.exp !== 'number'
      ) {
        throw new InvalidTokenError('not a guest credential');
      }
      return {
        participantId: payload.sub,
        meetingId: payload.mid,
        expiresAt: new Date(payload.exp * 1000),
      };
    } catch (error) {
      if (error instanceof InvalidTokenError) throw error;
      throw new InvalidTokenError(error instanceof Error ? error.name : 'invalid guest credential');
    }
  }
}
