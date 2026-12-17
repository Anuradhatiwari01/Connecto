import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  ForbiddenException,
  Inject,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ALLOW_GUEST_KEY } from './decorators/allow-guest.decorator';
import { ALLOW_UNPROVISIONED_KEY } from './decorators/allow-unprovisioned.decorator';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { GuestCredentialService, isGuestToken } from './guest-credential.service';
import type { GuestPrincipal } from './guest-principal';
import { GUEST_RESOLVER, type GuestResolver } from './guest-resolver';
import {
  InvalidTokenError,
  JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';
import { PRINCIPAL_RESOLVER, type PrincipalResolver } from './principal-resolver';
import type { AuthenticatedRequest } from './principal';

// Real tokens are well under 4 KB. Reject oversized input before any parsing.
const MAX_TOKEN_LENGTH = 8_192;
const BEARER = /^Bearer ([^\s]+)$/i;

/**
 * Registered globally: every route needs a valid bearer token unless it is
 * marked @Public(), and the token's owner must belong to an organization unless the
 * route is marked @AllowUnprovisioned(). Responses never say why a token was refused. The reason
 * code goes to the debug log, never the token or its claims.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: JwtVerifierService,
    @Inject(PRINCIPAL_RESOLVER) private readonly resolver: PrincipalResolver,
    private readonly guestCredentials: GuestCredentialService,
    @Inject(GUEST_RESOLVER) private readonly guestResolver: GuestResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Gateways authenticate during the handshake, where a bearer token is checked once per connection.
    if (context.getType() !== 'http') {
      return true;
    }
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new UnauthorizedException();
    }

    // A guest credential is accepted only where the route says so. Anywhere else it goes to the
    // member verifier, which refuses it (it is not an asymmetric token from our identity provider).
    const allowGuest = this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_GUEST_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowGuest && isGuestToken(token)) {
      request.guest = await this.authenticateGuest(token);
      return true;
    }

    try {
      request.identity = await this.verifier.verify(token);
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        this.logger.debug(`Token refused: ${error.reason}`);
        throw new UnauthorizedException();
      }
      if (error instanceof VerifierUnavailableError) {
        this.logger.warn(error.message);
        throw new ServiceUnavailableException('Authentication is temporarily unavailable');
      }
      throw error;
    }

    const principal = await this.resolver.resolve(request.identity);
    if (principal) {
      request.principal = principal;
      return true;
    }
    const allowUnprovisioned = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_UNPROVISIONED_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!allowUnprovisioned) {
      throw new ForbiddenException('Create or join an organization first');
    }
    return true;
  }

  private async authenticateGuest(token: string): Promise<GuestPrincipal> {
    try {
      const claims = await this.guestCredentials.verify(token);
      const guest = await this.guestResolver.resolve(claims);
      if (guest) {
        return guest;
      }
      this.logger.debug('Guest credential refused: no such guest');
    } catch (error) {
      if (!(error instanceof InvalidTokenError)) {
        throw error;
      }
      this.logger.debug(`Guest credential refused: ${error.reason}`);
    }
    throw new UnauthorizedException();
  }
}

function extractBearerToken(header: string | string[] | undefined): string | undefined {
  if (typeof header !== 'string' || header.length > MAX_TOKEN_LENGTH + 7) {
    return undefined;
  }
  return BEARER.exec(header)?.[1];
}
