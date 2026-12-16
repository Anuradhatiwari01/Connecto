import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import type { Identity } from '../identity';
import type { AuthenticatedRequest } from '../principal';

/** Injects the verified identity. Valid on any route that is not @Public(). */
export const CurrentIdentity = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Identity => {
    const { identity } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!identity) {
      throw new UnauthorizedException();
    }
    return identity;
  },
);

/** Injects the principal if the identity has an account, otherwise undefined. */
export const MaybePrincipal = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<AuthenticatedRequest>().principal;
});
