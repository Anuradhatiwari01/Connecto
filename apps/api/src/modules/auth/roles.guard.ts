import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@connecto/shared';

import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { ROLES_KEY } from './decorators/roles.decorator';
import type { AuthenticatedRequest } from './principal';

/** Runs after AuthGuard. Routes without @Roles() accept any authenticated user. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, targets);
    if (!required || required.length === 0) {
      return true;
    }

    const { principal } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!principal) {
      // Fail closed if guard order is ever broken.
      throw new UnauthorizedException();
    }
    if (!required.includes(principal.role)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
