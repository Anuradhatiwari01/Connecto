import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ConfigService } from '@nestjs/config';
import { createLocalJWKSet, createRemoteJWKSet, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { AppEnv } from '../../config';
import {
  createTestIdp,
  TEST_AUDIENCE,
  TEST_ISSUER,
  type TestIdp,
} from '../../testing/auth-fixtures';
import {
  InvalidTokenError,
  JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';

function configWith(overrides: Partial<Record<keyof AppEnv, string>> = {}) {
  const values: Record<string, string> = {
    AUTH_ISSUER: TEST_ISSUER,
    AUTH_AUDIENCE: TEST_AUDIENCE,
    ...overrides,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService<AppEnv, true>;
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('JwtVerifierService', () => {
  let idp: TestIdp;
  let verifier: JwtVerifierService;

  beforeAll(async () => {
    idp = await createTestIdp();
    verifier = new JwtVerifierService(configWith(), idp.jwks);
  });

  async function refusalReason(token: string): Promise<string> {
    const error = await verifier.verify(token).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidTokenError);
    return (error as InvalidTokenError).reason;
  }

  it('returns the identity for a valid token', async () => {
    const token = await idp.sign({
      claims: { email: 'Host@Example.com', email_verified: true, name: ' Dr Host ' },
    });

    await expect(verifier.verify(token)).resolves.toEqual({
      subject: 'idp|user-1',
      email: 'host@example.com',
      emailVerified: true,
      name: 'Dr Host',
      expiresAt: expect.any(Date),
    });
  });

  it('works with only a subject', async () => {
    await expect(verifier.verify(await idp.sign())).resolves.toEqual({
      subject: 'idp|user-1',
      emailVerified: false,
      expiresAt: expect.any(Date),
    });
  });

  it.each([
    ['missing', undefined],
    ['false', false],
    ['the string "true"', 'true'],
    ['1', 1],
  ])('does not treat an email as verified when email_verified is %s', async (_label, value) => {
    const token = await idp.sign({ claims: { email: 'a@example.com', email_verified: value } });

    await expect(verifier.verify(token)).resolves.toMatchObject({ emailVerified: false });
  });

  it('ignores claims that are not strings or are blank', async () => {
    const token = await idp.sign({ claims: { email: 42, name: '   ' } });

    await expect(verifier.verify(token)).resolves.toEqual({
      subject: 'idp|user-1',
      emailVerified: false,
      expiresAt: expect.any(Date),
    });
  });

  it('never reads an organization or role from the token', async () => {
    const token = await idp.sign({
      claims: { org_id: '0192f6a0-0000-7000-8000-000000000001', role: 'org_admin' },
    });
    const identity = await verifier.verify(token);

    expect(identity).not.toHaveProperty('organizationId');
    expect(identity).not.toHaveProperty('role');
  });

  it('reports when the token expires, to the second', async () => {
    const before = Math.floor(Date.now() / 1000);
    const { expiresAt } = await verifier.verify(await idp.sign({ expiresAt: '10m' }));

    expect(Math.floor(expiresAt.getTime() / 1000) - before).toBeGreaterThanOrEqual(599);
    expect(Math.floor(expiresAt.getTime() / 1000) - before).toBeLessThanOrEqual(601);
  });

  it('accepts ES256 tokens as well as RS256', async () => {
    const es = await createTestIdp('ES256');
    const esVerifier = new JwtVerifierService(configWith(), es.jwks);

    await expect(esVerifier.verify(await es.sign())).resolves.toMatchObject({
      subject: 'idp|user-1',
    });
  });

  it('refuses an expired token', async () => {
    expect(await refusalReason(await idp.sign({ expiresAt: '-1m' }))).toBe('ERR_JWT_EXPIRED');
  });

  it('refuses a token that is not valid yet', async () => {
    const reason = await refusalReason(await idp.sign({ notBefore: '10m' }));
    expect(reason).toBe('ERR_JWT_CLAIM_VALIDATION_FAILED');
  });

  it.each([
    ['issuer', { iss: 'https://evil.test/' }],
    ['audience', { aud: 'another-api' }],
  ])('refuses a token with the wrong %s', async (_name, claims) => {
    expect(await refusalReason(await idp.sign({ claims }))).toBe('ERR_JWT_CLAIM_VALIDATION_FAILED');
  });

  it('refuses a token signed with a different key', async () => {
    const attacker = await createTestIdp();
    expect(await refusalReason(await attacker.sign())).toBe(
      'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
    );
  });

  it('refuses a token whose key id is unknown', async () => {
    const stranger = createLocalJWKSet({ keys: [] });
    const strict = new JwtVerifierService(configWith(), stranger);
    await expect(strict.verify(await idp.sign())).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('refuses a symmetric HS256 token, even one keyed with the public key material', async () => {
    const forged = await new SignJWT({
      sub: 'x',
      iss: TEST_ISSUER,
      aud: TEST_AUDIENCE,
    })
      .setProtectedHeader({ alg: 'HS256', kid: 'test-key' })
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(JSON.stringify(idp.publicJwk)));

    await expect(verifier.verify(forged)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('refuses an unsigned token (alg none)', async () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
      sub: 'x',
      iss: TEST_ISSUER,
      aud: TEST_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 300,
    })}.`;

    await expect(verifier.verify(unsigned)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it.each([
    ['garbage', 'not-a-token'],
    ['an empty signature', 'aaa.bbb.'],
  ])('refuses %s', async (_name, token) => {
    await expect(verifier.verify(token)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('refuses a token with no subject', async () => {
    const token = await idp.sign({ claims: { sub: undefined } });

    expect(await refusalReason(token)).toBe('missing_subject');
  });

  describe('with a remote key set', () => {
    let server: Server;
    let url: string;
    let hits = 0;

    beforeAll(async () => {
      server = createServer((_req, res) => {
        hits += 1;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ keys: [idp.publicJwk] }));
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/jwks`;
    });

    afterAll(async () => {
      await new Promise((resolve) => server.close(resolve));
    });

    it('fetches the keys over HTTP once and caches them', async () => {
      const remote = new JwtVerifierService(configWith(), createRemoteJWKSet(new URL(url)));

      await remote.verify(await idp.sign());
      await remote.verify(await idp.sign());

      expect(hits).toBe(1);
    });

    it('reports unavailable, not invalid, when the key set cannot be reached', async () => {
      await new Promise((resolve) => server.close(resolve));
      const remote = new JwtVerifierService(
        configWith(),
        createRemoteJWKSet(new URL(url), { timeoutDuration: 500 }),
      );

      await expect(remote.verify(await idp.sign())).rejects.toBeInstanceOf(
        VerifierUnavailableError,
      );
    });
  });
});
