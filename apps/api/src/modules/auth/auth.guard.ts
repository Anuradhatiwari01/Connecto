import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import {
  InvalidTokenError,
  JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';
import type { AuthenticatedRequest } from './principal';

// Real tokens are well under 4 KB. Reject oversized input before any parsing.
const MAX_TOKEN_LENGTH = 8_192;
const BEARER = /^Bearer ([^\s]+)$/i;

/**
 * Registered globally: every route needs a valid bearer token unless it is
 * marked @Public(). Responses never say why a token was refused. The reason
 * code goes to the debug log, never the token or its claims.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: JwtVerifierService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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

    try {
      request.principal = await this.verifier.verify(token);
      return true;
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
  }
}

function extractBearerToken(header: string | string[] | undefined): string | undefined {
  if (typeof header !== 'string' || header.length > MAX_TOKEN_LENGTH + 7) {
    return undefined;
  }
  return BEARER.exec(header)?.[1];
}
