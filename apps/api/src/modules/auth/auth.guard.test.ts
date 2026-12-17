import {
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { AuthGuard } from './auth.guard';
import { ALLOW_GUEST_KEY } from './decorators/allow-guest.decorator';
import { ALLOW_UNPROVISIONED_KEY } from './decorators/allow-unprovisioned.decorator';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import type { GuestCredentialService } from './guest-credential.service';
import type { GuestClaims, GuestPrincipal } from './guest-principal';
import type { GuestResolver } from './guest-resolver';
import type { Identity } from './identity';
import {
  InvalidTokenError,
  type JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';
import type { AuthenticatedRequest, Principal } from './principal';
import type { PrincipalResolver } from './principal-resolver';

const identity: Identity = {
  subject: 's',
  email: 'u@example.com',
  emailVerified: true,
  expiresAt: new Date(Date.now() + 300_000),
};
const guest: GuestPrincipal = {
  participantId: 'p1',
  meetingId: 'm1',
  organizationId: 'o',
  name: 'Guest',
};
const claims: GuestClaims = {
  participantId: 'p1',
  meetingId: 'm1',
  expiresAt: new Date(Date.now() + 300_000),
};
/** Only the header matters: the guard decides who verifies a token from its algorithm. */
const GUEST_TOKEN = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.e30.sig`;
const principal: Principal = {
  userId: 'u1',
  subject: 's',
  organizationId: 'o',
  role: 'host',
  email: 'u@example.com',
  name: 'U',
};

function setup(
  options: {
    isPublic?: boolean;
    allowUnprovisioned?: boolean;
    allowGuest?: boolean;
    verify?: () => Promise<Identity>;
    principal?: Principal | null;
    verifyGuest?: () => Promise<GuestClaims>;
    guest?: GuestPrincipal | null;
  } = {},
) {
  const verify = vi.fn(options.verify ?? (() => Promise.resolve(identity)));
  const resolve = vi.fn(() =>
    Promise.resolve(options.principal === undefined ? principal : options.principal),
  );
  const verifyGuest = vi.fn(options.verifyGuest ?? (() => Promise.resolve(claims)));
  const resolveGuest = vi.fn(() =>
    Promise.resolve(options.guest === undefined ? guest : options.guest),
  );
  const metadata: Record<string, unknown> = {
    [ALLOW_GUEST_KEY]: options.allowGuest,
    [IS_PUBLIC_KEY]: options.isPublic,
    [ALLOW_UNPROVISIONED_KEY]: options.allowUnprovisioned,
  };
  const reflector = { getAllAndOverride: (key: string) => metadata[key] } as unknown as Reflector;
  const guard = new AuthGuard(
    reflector,
    { verify } as unknown as JwtVerifierService,
    { resolve } as PrincipalResolver,
    { verify: verifyGuest } as unknown as GuestCredentialService,
    { resolve: resolveGuest } as GuestResolver,
  );

  const run = (authorization?: string | string[], type = 'http') => {
    const request: AuthenticatedRequest = { headers: { authorization } };
    const context = {
      getType: () => type,
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };
  return { verify, resolve, verifyGuest, resolveGuest, run };
}

describe('AuthGuard', () => {
  it('does nothing in a WebSocket context, which authenticates at the handshake', async () => {
    const { run, verify, resolve } = setup();

    await expect(run(undefined, 'ws').result).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
  });

  it('skips verification on a public route', async () => {
    const { run, verify, resolve } = setup({ isPublic: true });

    await expect(run().result).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
  });

  it('attaches the identity and the principal for a valid bearer token, whatever the scheme casing', async () => {
    const { run, verify, resolve } = setup();
    const { request, result } = run('bearer abc.def.ghi');

    await expect(result).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('abc.def.ghi');
    expect(resolve).toHaveBeenCalledWith(identity);
    expect(request.identity).toEqual(identity);
    expect(request.principal).toEqual(principal);
  });

  it.each([
    undefined,
    '',
    'Bearer',
    'Bearer  ',
    'Token abc',
    'Bearer a b',
    ['Bearer a', 'Bearer b'],
  ])('answers 401 without calling the verifier for the header %j', async (header) => {
    const { run, verify } = setup();

    await expect(run(header).result).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verify).not.toHaveBeenCalled();
  });

  it('answers 401 with a generic message when the token is invalid, and never looks up an account', async () => {
    const { run, resolve } = setup({
      verify: () => Promise.reject(new InvalidTokenError('ERR_JWT_EXPIRED')),
    });
    const error = await run('Bearer x').result.catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(JSON.stringify((error as UnauthorizedException).getResponse())).not.toContain('EXPIRED');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('answers 503, not 401, when the key set is unreachable', async () => {
    const { run } = setup({ verify: () => Promise.reject(new VerifierUnavailableError()) });

    await expect(run('Bearer x').result).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not swallow unexpected errors', async () => {
    const { run } = setup({ verify: () => Promise.reject(new Error('bug')) });

    await expect(run('Bearer x').result).rejects.toThrow('bug');
  });

  describe('a guest credential', () => {
    it('is accepted on a route marked @AllowGuest(), as a guest with no member identity', async () => {
      const { run, verify, verifyGuest, resolveGuest } = setup({ allowGuest: true });
      const { request, result } = run(`Bearer ${GUEST_TOKEN}`);

      await expect(result).resolves.toBe(true);
      expect(verifyGuest).toHaveBeenCalledWith(GUEST_TOKEN);
      expect(resolveGuest).toHaveBeenCalledWith(claims);
      expect(request.guest).toEqual(guest);
      expect(request.principal).toBeUndefined();
      expect(request.identity).toBeUndefined();
      expect(verify).not.toHaveBeenCalled();
    });

    it('is refused on any other route, by the member verifier, and never looked up', async () => {
      const { run, verify, verifyGuest, resolveGuest } = setup({
        verify: () => Promise.reject(new InvalidTokenError('alg not allowed')),
      });

      await expect(run(`Bearer ${GUEST_TOKEN}`).result).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(verify).toHaveBeenCalled();
      expect(verifyGuest).not.toHaveBeenCalled();
      expect(resolveGuest).not.toHaveBeenCalled();
    });

    it('leaves a member token on a guest route to the member verifier', async () => {
      const { run, verify, verifyGuest } = setup({ allowGuest: true });
      const { request, result } = run('Bearer abc.def.ghi');

      await expect(result).resolves.toBe(true);
      expect(verify).toHaveBeenCalled();
      expect(verifyGuest).not.toHaveBeenCalled();
      expect(request.principal).toEqual(principal);
      expect(request.guest).toBeUndefined();
    });

    it('answers 401 for a bad credential, without saying why', async () => {
      const { run, resolveGuest } = setup({
        allowGuest: true,
        verifyGuest: () => Promise.reject(new InvalidTokenError('ERR_JWT_EXPIRED')),
      });
      const error = await run(`Bearer ${GUEST_TOKEN}`).result.catch((e: unknown) => e);

      expect(error).toBeInstanceOf(UnauthorizedException);
      expect(JSON.stringify((error as UnauthorizedException).getResponse())).not.toContain(
        'EXPIRED',
      );
      expect(resolveGuest).not.toHaveBeenCalled();
    });

    it('answers 401 when the guest no longer exists or the link was revoked', async () => {
      const { run } = setup({ allowGuest: true, guest: null });

      await expect(run(`Bearer ${GUEST_TOKEN}`).result).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('does not swallow unexpected errors', async () => {
      const { run } = setup({
        allowGuest: true,
        verifyGuest: () => Promise.reject(new Error('bug')),
      });

      await expect(run(`Bearer ${GUEST_TOKEN}`).result).rejects.toThrow('bug');
    });
  });

  describe('an identity with no account yet', () => {
    it('answers 403 on an ordinary route', async () => {
      const { run } = setup({ principal: null });

      await expect(run('Bearer x').result).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('is let through on a route that allows it, with an identity but no principal', async () => {
      const { run } = setup({ principal: null, allowUnprovisioned: true });
      const { request, result } = run('Bearer x');

      await expect(result).resolves.toBe(true);
      expect(request.identity).toEqual(identity);
      expect(request.principal).toBeUndefined();
    });
  });

  it('still attaches the principal on a route that allows unprovisioned callers', async () => {
    const { run } = setup({ allowUnprovisioned: true });
    const { request, result } = run('Bearer x');

    await expect(result).resolves.toBe(true);
    expect(request.principal).toEqual(principal);
  });
});
