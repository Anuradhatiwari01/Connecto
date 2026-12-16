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
  TEST_ORG_ID,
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
    AUTH_ORG_CLAIM: 'org_id',
    AUTH_ROLE_CLAIM: 'role',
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

  it('returns the principal for a valid token', async () => {
    const token = await idp.sign({
      claims: { role: 'host', email: 'Host@Example.com', name: 'Dr Host' },
    });

    await expect(verifier.verify(token)).resolves.toEqual({
      subject: 'idp|user-1',
      organizationId: TEST_ORG_ID,
      role: 'host',
      email: 'host@example.com',
      name: 'Dr Host',
    });
  });

  it('accepts ES256 tokens as well as RS256', async () => {
    const es = await createTestIdp('ES256');
    const esVerifier = new JwtVerifierService(configWith(), es.jwks);

    await expect(esVerifier.verify(await es.sign())).resolves.toMatchObject({
      role: 'participant',
    });
  });

  it('reads the claims named in config', async () => {
    const custom = new JwtVerifierService(
      configWith({
        AUTH_ORG_CLAIM: 'https://connecto/org',
        AUTH_ROLE_CLAIM: 'https://connecto/role',
      }),
      idp.jwks,
    );
    const token = await idp.sign({
      claims: {
        org_id: undefined,
        role: undefined,
        'https://connecto/org': TEST_ORG_ID,
        'https://connecto/role': 'org_admin',
      },
    });

    await expect(custom.verify(token)).resolves.toMatchObject({
      organizationId: TEST_ORG_ID,
      role: 'org_admin',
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
      org_id: TEST_ORG_ID,
      role: 'org_admin',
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
      org_id: TEST_ORG_ID,
      role: 'org_admin',
    })}.`;

    await expect(verifier.verify(unsigned)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it.each([
    ['garbage', 'not-a-token'],
    ['an empty signature', 'aaa.bbb.'],
  ])('refuses %s', async (_name, token) => {
    await expect(verifier.verify(token)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it.each([
    ['subject', { sub: undefined }, 'missing_subject'],
    ['organization', { org_id: undefined }, 'missing_or_invalid_organization'],
    ['organization that is not a UUID', { org_id: 'acme' }, 'missing_or_invalid_organization'],
    ['role', { role: undefined }, 'missing_or_invalid_role'],
    ['role that does not exist', { role: 'superuser' }, 'missing_or_invalid_role'],
    ['role of the wrong type', { role: ['host'] }, 'missing_or_invalid_role'],
  ])('refuses a token with a missing or invalid %s', async (_name, claims, reason) => {
    const error = await verifier.verify(await idp.sign({ claims })).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(InvalidTokenError);
    expect((error as InvalidTokenError).reason).toBe(reason);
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
