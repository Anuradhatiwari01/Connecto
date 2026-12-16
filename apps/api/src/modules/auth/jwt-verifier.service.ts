import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { USER_ROLES, type UserRole } from '@connecto/shared';
import { errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

import type { AppEnv } from '../../config';
import type { Principal } from './principal';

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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  private readonly orgClaim: string;
  private readonly roleClaim: string;

  constructor(
    config: ConfigService<AppEnv, true>,
    @Inject(JWKS_RESOLVER) private readonly keys: JWTVerifyGetKey,
  ) {
    this.issuer = config.get('AUTH_ISSUER', { infer: true });
    this.audience = config.get('AUTH_AUDIENCE', { infer: true });
    this.orgClaim = config.get('AUTH_ORG_CLAIM', { infer: true });
    this.roleClaim = config.get('AUTH_ROLE_CLAIM', { infer: true });
  }

  /** Verifies signature, issuer, audience and expiry, then reads the principal from the claims. */
  async verify(token: string): Promise<Principal> {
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
    return this.toPrincipal(payload);
  }

  private classify(error: unknown): Error {
    // A JOSEError means the token (or its key id) is wrong. Anything else, and a
    // key-fetch timeout, is our side or the provider's, so callers should retry.
    if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) {
      return new InvalidTokenError(error.code);
    }
    return new VerifierUnavailableError();
  }

  private toPrincipal(payload: JWTPayload): Principal {
    const { sub } = payload;
    const organizationId = payload[this.orgClaim];
    const role = payload[this.roleClaim];

    if (typeof sub !== 'string' || sub === '') {
      throw new InvalidTokenError('missing_subject');
    }
    if (typeof organizationId !== 'string' || !UUID.test(organizationId)) {
      throw new InvalidTokenError('missing_or_invalid_organization');
    }
    if (typeof role !== 'string' || !isUserRole(role)) {
      throw new InvalidTokenError('missing_or_invalid_role');
    }

    const principal: Principal = {
      subject: sub,
      organizationId: organizationId.toLowerCase(),
      role,
    };
    if (typeof payload.email === 'string') principal.email = payload.email.toLowerCase();
    if (typeof payload.name === 'string') principal.name = payload.name;
    return principal;
  }
}

function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}
