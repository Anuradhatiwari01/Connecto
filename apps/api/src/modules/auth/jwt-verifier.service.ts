import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

import type { AppEnv } from '../../config';
import type { Identity } from './identity';

export const JWKS_RESOLVER = Symbol('JWKS_RESOLVER');

/** Only asymmetric algorithms. Symmetric ones would let anyone with the public key forge tokens. */
const ALLOWED_ALGORITHMS = [
  'RS256',
  'RS384',
  'RS512',
  'PS256',
  'PS384',
  'PS512',
  'ES256',
  'ES384',
  'EdDSA',
];
const CLOCK_TOLERANCE_SECONDS = 5;

/** The token is bad: wrong signature, expired, wrong audience, missing claims. Maps to 401. */
export class InvalidTokenError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'InvalidTokenError';
  }
}

/** The token could not be checked because the key set is unreachable. Maps to 503, not 401. */
export class VerifierUnavailableError extends Error {
  constructor() {
    super('Identity provider keys are unreachable');
    this.name = 'VerifierUnavailableError';
  }
}

@Injectable()
export class JwtVerifierService {
  private readonly issuer: string;
  private readonly audience: string;

  constructor(
    config: ConfigService<AppEnv, true>,
    @Inject(JWKS_RESOLVER) private readonly keys: JWTVerifyGetKey,
  ) {
    this.issuer = config.get('AUTH_ISSUER', { infer: true });
    this.audience = config.get('AUTH_AUDIENCE', { infer: true });
  }

  /** Verifies signature, issuer, audience and expiry, then reads the identity from the claims. */
  async verify(token: string): Promise<Identity> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, this.keys, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: ALLOWED_ALGORITHMS,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        requiredClaims: ['exp'],
      }));
    } catch (error) {
      throw this.classify(error);
    }
    return toIdentity(payload);
  }

  private classify(error: unknown): Error {
    // A JOSEError means the token (or its key id) is wrong. Anything else, and a
    // key-fetch timeout, is our side or the provider's, so callers should retry.
    if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) {
      return new InvalidTokenError(error.code);
    }
    return new VerifierUnavailableError();
  }
}

function toIdentity(payload: JWTPayload): Identity {
  const { sub, email, name } = payload;
  if (typeof sub !== 'string' || sub === '') {
    throw new InvalidTokenError('missing_subject');
  }
  // `exp` is required by the verification options, so it is always a number here.
  const identity: Identity = {
    subject: sub,
    emailVerified: payload.email_verified === true,
    expiresAt: new Date((payload.exp ?? 0) * 1000),
  };
  if (typeof email === 'string' && email.trim() !== '') {
    identity.email = email.trim().toLowerCase();
  }
  if (typeof name === 'string' && name.trim() !== '') {
    identity.name = name.trim();
  }
  return identity;
}
