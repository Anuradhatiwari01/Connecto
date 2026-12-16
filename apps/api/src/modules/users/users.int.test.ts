import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../../prisma';
import { createTestIdp, type TestIdp } from '../../testing/auth-fixtures';
import { createTestApp } from '../../testing/create-test-app';
import { resetDatabase } from '../../testing/reset-database';
import { JWKS_RESOLVER } from '../auth/jwt-verifier.service';

describe('/me (integration)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let idp: TestIdp;
  let orgId: string;

  const http = () => request(app.getHttpServer());

  /** A token for a user of the seeded organization. */
  const tokenFor = (subject: string, claims: Record<string, unknown> = {}) =>
    idp.sign({
      claims: {
        sub: subject,
        org_id: orgId,
        email: `${subject.replace(/\W/g, '')}@example.com`,
        name: `User ${subject}`,
        ...claims,
      },
    });

  const getMe = (token: string) => http().get('/me').set('authorization', `Bearer ${token}`);
  const patchMe = (token: string, body: object) =>
    http().patch('/me').set('authorization', `Bearer ${token}`).send(body);

  beforeAll(async () => {
    idp = await createTestIdp();
    app = await createTestApp({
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

  describe('GET /me', () => {
    it('requires a token', async () => {
      await http().get('/me').expect(401);
    });

    it('creates the user on the first call and returns them with their organization', async () => {
      const response = await getMe(await tokenFor('idp|alice', { role: 'host' })).expect(200);

      expect(response.body).toEqual({
        user: {
          id: expect.any(String),
          email: 'idpalice@example.com',
          name: 'User idp|alice',
          timezone: 'UTC',
          role: 'host',
          createdAt: expect.any(String),
        },
        organization: { id: orgId, name: 'Clinic' },
      });
      expect(await prisma.user.count()).toBe(1);
    });

    it('does not expose the identity provider id', async () => {
      const response = await getMe(
        await tokenFor('idp|secret-subject-9', { name: 'Alice', email: 'alice@example.com' }),
      ).expect(200);
      expect(JSON.stringify(response.body)).not.toContain('secret-subject-9');
      expect(response.body.user).not.toHaveProperty('externalId');
    });

    it('returns the same user on repeat calls without duplicating', async () => {
      const token = await tokenFor('idp|alice');
      const first = await getMe(token).expect(200);
      const second = await getMe(token).expect(200);

      expect(second.body.user.id).toBe(first.body.user.id);
      expect(await prisma.user.count()).toBe(1);
    });

    it('creates exactly one user when the first calls arrive at the same time', async () => {
      const token = await tokenFor('idp|alice');
      const responses = await Promise.all(Array.from({ length: 6 }, () => getMe(token)));

      expect(responses.map((r) => r.status)).toEqual(Array(6).fill(200));
      expect(new Set(responses.map((r) => r.body.user.id)).size).toBe(1);
      expect(await prisma.user.count()).toBe(1);
    });

    it('falls back to the email name when the token has no name', async () => {
      const response = await getMe(
        await tokenFor('idp|bob', { name: undefined, email: 'bob@example.com' }),
      );
      expect(response.body.user.name).toBe('bob');
    });

    it('keeps the role in step with the token', async () => {
      await getMe(await tokenFor('idp|alice', { role: 'participant' })).expect(200);
      const promoted = await getMe(await tokenFor('idp|alice', { role: 'org_admin' })).expect(200);

      expect(promoted.body.user.role).toBe('org_admin');
      expect((await prisma.user.findFirstOrThrow()).role).toBe('org_admin');
    });

    it('refuses a first call whose token has no email', async () => {
      await getMe(await tokenFor('idp|alice', { email: undefined })).expect(403);
      expect(await prisma.user.count()).toBe(0);
    });

    it('refuses a token for an organization that does not exist', async () => {
      const token = await tokenFor('idp|alice', { org_id: '0192f6a0-0000-7000-8000-00000000dead' });

      await getMe(token).expect(403);
      expect(await prisma.user.count()).toBe(0);
    });

    it('refuses a known user whose token names a different organization', async () => {
      const other = await prisma.organization.create({ data: { name: 'Other Clinic' } });
      await getMe(await tokenFor('idp|alice')).expect(200);

      await getMe(await tokenFor('idp|alice', { org_id: other.id })).expect(403);
      expect((await prisma.user.findFirstOrThrow()).organizationId).toBe(orgId);
    });

    it('answers 409 when another account in the organization already uses the email', async () => {
      await getMe(await tokenFor('idp|alice', { email: 'shared@example.com' })).expect(200);

      await getMe(await tokenFor('idp|mallory', { email: 'shared@example.com' })).expect(409);
      expect(await prisma.user.count()).toBe(1);
    });
  });

  describe('PATCH /me', () => {
    it('requires a token', async () => {
      await http().patch('/me').send({ name: 'X' }).expect(401);
    });

    it('updates name and time zone and returns the profile', async () => {
      const token = await tokenFor('idp|alice');
      const response = await patchMe(token, {
        name: '  Dr Asha Rao ',
        timezone: 'Asia/Kolkata',
      }).expect(200);

      expect(response.body.user).toMatchObject({ name: 'Dr Asha Rao', timezone: 'Asia/Kolkata' });
      expect((await getMe(token)).body.user).toMatchObject({
        name: 'Dr Asha Rao',
        timezone: 'Asia/Kolkata',
      });
    });

    it('creates the user when the first call is a PATCH', async () => {
      await patchMe(await tokenFor('idp|alice'), { timezone: 'Europe/London' }).expect(200);
      expect(await prisma.user.count()).toBe(1);
    });

    it('changes only the field that was sent', async () => {
      const token = await tokenFor('idp|alice');
      await patchMe(token, { name: 'New Name' }).expect(200);

      expect((await getMe(token)).body.user).toMatchObject({ name: 'New Name', timezone: 'UTC' });
    });

    it.each([
      ['an unknown time zone', { timezone: 'Mars/Olympus_Mons' }],
      ['a time zone in the wrong case', { timezone: 'asia/kolkata' }],
      ['a UTC offset instead of a zone', { timezone: '+01:00' }],
      ['a blank name', { name: '   ' }],
      ['a name over 100 characters', { name: 'x'.repeat(101) }],
      ['a name that is not a string', { name: 42 }],
      ['an empty body', {}],
    ])('rejects %s with 400', async (_label, body) => {
      const response = await patchMe(await tokenFor('idp|alice'), body).expect(400);
      expect(response.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    });

    it.each(['role', 'email', 'organizationId', 'id', 'externalId'])(
      'refuses to change %s through the profile endpoint',
      async (field) => {
        const token = await tokenFor('idp|alice');
        await getMe(token).expect(200);
        await patchMe(token, { name: 'Ok', [field]: 'org_admin' }).expect(400);

        const stored = await prisma.user.findFirstOrThrow();
        expect(stored.role).toBe('participant');
        expect(stored.name).toBe('User idp|alice');
      },
    );

    it('only ever changes the caller, never another user', async () => {
      const aliceToken = await tokenFor('idp|alice');
      const bobToken = await tokenFor('idp|bob');
      await getMe(bobToken).expect(200);

      await patchMe(aliceToken, { name: 'Alice Renamed', timezone: 'Asia/Tokyo' }).expect(200);

      const bob = (await getMe(bobToken)).body.user;
      expect(bob).toMatchObject({ name: 'User idp|bob', timezone: 'UTC' });
    });

    it('keeps users of other organizations apart, even with the same email', async () => {
      const other = await prisma.organization.create({ data: { name: 'Other Clinic' } });
      const sameEmail = { email: 'twin@example.com' };
      await getMe(await tokenFor('idp|one', sameEmail)).expect(200);
      await getMe(await tokenFor('idp|two', { ...sameEmail, org_id: other.id })).expect(200);

      const response = await getMe(await tokenFor('idp|two', { ...sameEmail, org_id: other.id }));
      expect(response.body.organization).toEqual({ id: other.id, name: 'Other Clinic' });
      expect(await prisma.user.count()).toBe(2);
    });
  });

  it('documents both routes in the OpenAPI spec', async () => {
    const response = await http().get('/docs-json').expect(200);
    expect(response.body.paths['/me']).toHaveProperty('get');
    expect(response.body.paths['/me']).toHaveProperty('patch');
  });
});
