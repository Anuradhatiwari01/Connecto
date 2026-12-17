import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import type { Actor } from '../actor';
import type { AuthenticatedRequest } from '../principal';

/** Injects the caller of a route marked @AllowGuest(): the member, or the guest. */
export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Actor => {
    const { principal, guest } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (principal) return { kind: 'member', principal };
    if (guest) return { kind: 'guest', guest };
    throw new UnauthorizedException();
  },
);
