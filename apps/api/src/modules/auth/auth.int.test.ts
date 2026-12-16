import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../../prisma';
import { createTestIdp, type TestIdp } from '../../testing/auth-fixtures';
import { createTestApp } from '../../testing/create-test-app';
import { seedUser, signAs } from '../../testing/identity';
import { ProbeController } from '../../testing/probe.controller';
import { resetDatabase } from '../../testing/reset-database';
import { JWKS_RESOLVER } from './jwt-verifier.service';

describe('authentication and authorization (integration)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let idp: TestIdp;
  let orgId: string;

  const get = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).get(path);
    return token ? call.set('authorization', `Bearer ${token}`) : call;
  };

  /** A member of the organization with the given role, and their token. */
  async function member(name: string, role: 'participant' | 'host' | 'org_admin' = 'participant') {
    const user = await seedUser(prisma, { name, role, organizationId: orgId });
    return { user, token: await signAs(idp, name) };
  }

  beforeAll(async () => {
    idp = await createTestIdp();
    app = await createTestApp({
      controllers: [ProbeController],
      rateLimit: true,
      overrides: (builder) => builder.overrideProvider(JWKS_RESOLVER).useValue(idp.jwks),
    });
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    orgId = (await prisma.organization.create({ data: { name: 'Clinic' } })).id;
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
      await member('alice');
      await get('/probe/private', await signAs(idp, 'alice', {})).expect(200);
      await get(
        '/probe/private',
        await idp.sign({ expiresAt: '-1m', claims: { sub: 'idp|alice' } }),
      ).expect(401);
    });

    it('refuses a token signed by another key, even for a real account', async () => {
      await member('alice', 'org_admin');
      const attacker = await createTestIdp();

      await get('/probe/private', await signAs(attacker, 'alice')).expect(401);
    });

    it('refuses a token for another audience', async () => {
      await member('alice');
      await get('/probe/private', await signAs(idp, 'alice', { aud: 'other' })).expect(401);
    });

    it('does not reveal why a token was refused', async () => {
      const expired = await get('/probe/private', await idp.sign({ expiresAt: '-1m' }));
      const garbage = await get('/probe/private', 'garbage');

      expect(expired.body.message).toBe(garbage.body.message);
    });
  });

  describe('the principal comes from the database', () => {
    it('exposes the account to the route', async () => {
      const { user, token } = await member('alice', 'host');
      const response = await get('/probe/private', token).expect(200);

      expect(response.body).toEqual({
        userId: user.id,
        subject: 'idp|alice',
        organizationId: orgId,
        role: 'host',
        email: 'alice@example.com',
        name: 'alice',
      });
    });

    it('ignores organization and role claims in the token', async () => {
      const { token } = await member('alice', 'participant');
      const other = await prisma.organization.create({ data: { name: 'Other' } });
      const forged = await signAs(idp, 'alice', { org_id: other.id, role: 'org_admin' });

      const response = await get('/probe/private', forged).expect(200);
      expect(response.body).toMatchObject({ organizationId: orgId, role: 'participant' });
      await get('/probe/admins', forged).expect(403);
      expect(token).toBeDefined();
    });

    it('applies a role change on the very next request', async () => {
      const { user, token } = await member('alice', 'participant');
      await get('/probe/hosts', token).expect(403);

      await prisma.user.update({ where: { id: user.id }, data: { role: 'host' } });
      await get('/probe/hosts', token).expect(200);

      await prisma.user.update({ where: { id: user.id }, data: { role: 'participant' } });
      await get('/probe/hosts', token).expect(403);
    });

    it('stops serving a deleted account immediately', async () => {
      const { user, token } = await member('alice', 'host');
      await get('/probe/private', token).expect(200);

      await prisma.user.delete({ where: { id: user.id } });
      await get('/probe/private', token).expect(403);
    });
  });

  describe('an identity with no account yet', () => {
    it('is refused on ordinary routes with a message that says what to do', async () => {
      const token = await signAs(idp, 'newcomer');
      const response = await get('/probe/private', token).expect(403);

      expect(response.body).toMatchObject({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Create or join an organization first',
      });
    });

    it('can still reach a route that allows it, and sees only its identity', async () => {
      const token = await signAs(idp, 'newcomer');
      const response = await get('/probe/identity', token).expect(200);

      expect(response.body).toEqual({
        subject: 'idp|newcomer',
        email: 'newcomer@example.com',
        emailVerified: true,
        name: 'newcomer',
        expiresAt: expect.any(String),
      });
    });

    it('still gets 401, not 403, when the token itself is bad', async () => {
      await get('/probe/identity', 'garbage').expect(401);
    });
  });

  describe('200: valid token', () => {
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
      const { token } = await member('alice');
      const response = await get('/probe/hosts', token).expect(403);
      expect(response.body).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    });

    it.each(['host', 'org_admin'] as const)('lets a %s through', async (role) => {
      const { token } = await member('alice', role);
      await get('/probe/hosts', token).expect(200);
    });

    it('does not treat org_admin as a host unless the route lists it', async () => {
      const host = await member('hosty', 'host');
      const admin = await member('adminy', 'org_admin');

      await get('/probe/admins', host.token).expect(403);
      await get('/probe/admins', admin.token).expect(200);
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
