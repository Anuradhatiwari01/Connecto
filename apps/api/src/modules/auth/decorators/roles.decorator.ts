import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@connecto/shared';

export const ROLES_KEY = 'auth:roles';

/** Allows only the listed roles. Roles do not inherit: list every role that may call the route. */
export const Roles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
