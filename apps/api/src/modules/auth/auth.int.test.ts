import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from '../../testing/create-test-app';
import { createTestIdp, TEST_ORG_ID, type TestIdp } from '../../testing/auth-fixtures';
import { ProbeController } from '../../testing/probe.controller';
import { JWKS_RESOLVER } from './jwt-verifier.service';

describe('authentication and authorization (integration)', () => {
  let app: NestFastifyApplication;
  let idp: TestIdp;

  const get = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).get(path);
    return token ? call.set('authorization', `Bearer ${token}`) : call;
  };

  beforeAll(async () => {
    idp = await createTestIdp();
    app = await createTestApp({
      controllers: [ProbeController],
      rateLimit: true,
      overrides: (builder) => builder.overrideProvider(JWKS_RESOLVER).useValue(idp.jwks),
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('401: no valid token', () => {
    it('refuses a request without a token, with the typed error body', async () => {
      const response = await get('/probe/private').expect(401);

      expect(response.body).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
      expect(response.body.requestId).toEqual(expect.any(String));
    });

    it.each([
      ['a non-bearer scheme', 'Basic dXNlcjpwdw=='],
      ['an empty bearer token', 'Bearer '],
      ['a token with spaces', 'Bearer a b'],
      ['garbage', 'Bearer not-a-jwt'],
    ])('refuses %s', async (_name, header) => {
      await request(app.getHttpServer())
        .get('/probe/private')
        .set('authorization', header)
        .expect(401);
    });

    it('refuses an oversized header without verifying it', async () => {
      await request(app.getHttpServer())
        .get('/probe/private')
        .set('authorization', `Bearer ${'a'.repeat(9_000)}`)
        .expect(401);
    });

    it('refuses an expired token', async () => {
      await get('/probe/private', await idp.sign({ expiresAt: '-1m' })).expect(401);
    });

    it('refuses a token signed by another key', async () => {
      const attacker = await createTestIdp();
      await get('/probe/private', await attacker.sign({ claims: { role: 'org_admin' } })).expect(
        401,
      );
    });

    it('refuses a token for another audience', async () => {
      await get('/probe/private', await idp.sign({ claims: { aud: 'other' } })).expect(401);
    });

    it('does not reveal why a token was refused', async () => {
      const expired = await get('/probe/private', await idp.sign({ expiresAt: '-1m' }));
      const garbage = await get('/probe/private', 'garbage');

      expect(expired.body.message).toBe(garbage.body.message);
    });
  });

  describe('200: valid token', () => {
    it('exposes the verified principal to the route', async () => {
      const token = await idp.sign({ claims: { role: 'host', email: 'a@example.com' } });
      const response = await get('/probe/private', token).expect(200);

      expect(response.body).toEqual({
        subject: 'idp|user-1',
        organizationId: TEST_ORG_ID,
        role: 'host',
        email: 'a@example.com',
      });
    });

    it('lets anyone reach a @Public route', async () => {
      await get('/probe/public').expect(200);
    });

    it('keeps the health probes public', async () => {
      await get('/health/live').expect(200);
      await get('/health/ready').expect(200);
    });
  });

  describe('403: wrong role', () => {
    it('refuses a participant on a host route', async () => {
      const response = await get('/probe/hosts', await idp.sign()).expect(403);
      expect(response.body).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    });

    it.each(['host', 'org_admin'])('lets a %s through', async (role) => {
      await get('/probe/hosts', await idp.sign({ claims: { role } })).expect(200);
    });

    it('does not treat org_admin as a host unless the route lists it', async () => {
      await get('/probe/admins', await idp.sign({ claims: { role: 'host' } })).expect(403);
      await get('/probe/admins', await idp.sign({ claims: { role: 'org_admin' } })).expect(200);
    });

    it('answers 401 before 403: no token on a role route is unauthenticated', async () => {
      await get('/probe/hosts').expect(401);
    });
  });

  describe('rate limiting', () => {
    it('answers 429 once a route exceeds its limit', async () => {
      await get('/probe/limited').expect(200);
      await get('/probe/limited').expect(200);
      await get('/probe/limited').expect(429);
    });

    it('does not rate limit health probes', async () => {
      for (let i = 0; i < 130; i += 1) {
        await get('/health/live').expect(200);
      }
    });
  });

  it('serves the OpenAPI docs without a token', async () => {
    const response = await get('/docs-json').expect(200);
    expect(response.body.components.securitySchemes.bearer).toMatchObject({ scheme: 'bearer' });
  });
});
