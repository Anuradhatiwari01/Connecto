import {
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { AuthGuard } from './auth.guard';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import {
  InvalidTokenError,
  type JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';
import type { AuthenticatedRequest, Principal } from './principal';

const principal: Principal = { subject: 's', organizationId: 'o', role: 'host' };

function setup(options: { isPublic?: boolean; verify?: () => Promise<Principal> } = {}) {
  const verify = vi.fn(options.verify ?? (() => Promise.resolve(principal)));
  const reflector = {
    getAllAndOverride: (key: string) => (key === IS_PUBLIC_KEY ? options.isPublic : undefined),
  } as unknown as Reflector;
  const guard = new AuthGuard(reflector, { verify } as unknown as JwtVerifierService);

  const run = (authorization?: string | string[]) => {
    const request: AuthenticatedRequest = { headers: { authorization } };
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };
  return { verify, run };
}

describe('AuthGuard', () => {
  it('skips verification on a public route', async () => {
    const { run, verify } = setup({ isPublic: true });

    await expect(run().result).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
  });

  it('attaches the principal for a valid bearer token, whatever the scheme casing', async () => {
    const { run, verify } = setup();
    const { request, result } = run('bearer abc.def.ghi');

    await expect(result).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('abc.def.ghi');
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

  it('answers 401 with a generic message when the token is invalid', async () => {
    const { run } = setup({
      verify: () => Promise.reject(new InvalidTokenError('ERR_JWT_EXPIRED')),
    });
    const error = await run('Bearer x').result.catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(JSON.stringify((error as UnauthorizedException).getResponse())).not.toContain('EXPIRED');
  });

  it('answers 503, not 401, when the key set is unreachable', async () => {
    const { run } = setup({ verify: () => Promise.reject(new VerifierUnavailableError()) });

    await expect(run('Bearer x').result).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not swallow unexpected errors', async () => {
    const { run } = setup({ verify: () => Promise.reject(new Error('bug')) });

    await expect(run('Bearer x').result).rejects.toThrow('bug');
  });
});
