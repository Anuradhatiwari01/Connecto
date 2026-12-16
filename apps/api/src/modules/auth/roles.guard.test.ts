import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { UserRole } from '@connecto/shared';
import { describe, expect, it } from 'vitest';

import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { ROLES_KEY } from './decorators/roles.decorator';
import type { Principal } from './principal';
import { RolesGuard } from './roles.guard';

function check(options: {
  roles?: UserRole[];
  isPublic?: boolean;
  role?: UserRole | null;
  type?: string;
}) {
  const metadata: Record<string, unknown> = {
    [ROLES_KEY]: options.roles,
    [IS_PUBLIC_KEY]: options.isPublic,
  };
  const reflector = { getAllAndOverride: (key: string) => metadata[key] } as unknown as Reflector;
  const principal: Principal | undefined =
    options.role === null || options.role === undefined
      ? undefined
      : {
          userId: 'u',
          subject: 's',
          organizationId: 'o',
          role: options.role,
          email: 'u@example.com',
          name: 'U',
        };
  const context = {
    getType: () => options.type ?? 'http',
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ headers: {}, principal }) }),
  } as unknown as ExecutionContext;
  return () => new RolesGuard(reflector).canActivate(context);
}

describe('RolesGuard', () => {
  it('does nothing in a WebSocket context', () => {
    expect(check({ roles: ['org_admin'], role: null, type: 'ws' })()).toBe(true);
  });

  it('allows any authenticated user when no roles are required', () => {
    expect(check({ role: 'participant' })()).toBe(true);
    expect(check({ roles: [], role: 'participant' })()).toBe(true);
  });

  it('allows a listed role and refuses others with 403', () => {
    expect(check({ roles: ['host', 'org_admin'], role: 'host' })()).toBe(true);
    expect(check({ roles: ['host'], role: 'participant' })).toThrow(ForbiddenException);
  });

  it('does not let org_admin stand in for a role that is not listed', () => {
    expect(check({ roles: ['host'], role: 'org_admin' })).toThrow(ForbiddenException);
  });

  it('skips the check on a public route', () => {
    expect(check({ roles: ['org_admin'], isPublic: true })()).toBe(true);
  });

  it('fails closed with 401 when a role route has no principal', () => {
    expect(check({ roles: ['host'], role: null })).toThrow(UnauthorizedException);
  });
});
