import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';
import { signAs } from '../../testing/identity';

describe('/me (integration)', () => {
  const h = useApp();
  const { http, auth, tokenFor } = helpers(h);

  const getMe = (token: string) => http().get('/me').set(auth(token));
  const patchMe = (token: string, body: object) => http().patch('/me').set(auth(token)).send(body);

  describe('GET /me', () => {
    it('requires a token', async () => {
      await http().get('/me').expect(401);
    });

    it('tells a signed-in person with no account yet that they have no organization', async () => {
      const response = await getMe(await signAs(h.idp, 'newcomer')).expect(200);

      expect(response.body).toEqual({ user: null, organization: null });
      expect(await h.prisma.user.count()).toBe(0);
    });

    it('returns a member with their organization', async () => {
      const response = await getMe(await tokenFor('alice', 'host')).expect(200);

      expect(response.body).toEqual({
        user: {
          id: expect.any(String),
          email: 'alice@example.com',
          name: 'alice',
          timezone: 'UTC',
          role: 'host',
          createdAt: expect.any(String),
        },
        organization: { id: h.orgId(), name: 'Clinic' },
      });
    });

    it('does not expose the identity provider id', async () => {
      const response = await getMe(await tokenFor('sam', 'participant')).expect(200);

      expect(JSON.stringify(response.body)).not.toContain('idp|sam');
      expect(response.body.user).not.toHaveProperty('externalId');
    });

    it('reflects a role change straight away', async () => {
      const token = await tokenFor('alice', 'participant');
      await h.prisma.user.updateMany({
        where: { email: 'alice@example.com' },
        data: { role: 'org_admin' },
      });

      expect((await getMe(token).expect(200)).body.user.role).toBe('org_admin');
    });

    it('never creates an account from a token', async () => {
      await getMe(await signAs(h.idp, 'newcomer')).expect(200);
      await getMe(await signAs(h.idp, 'newcomer')).expect(200);

      expect(await h.prisma.user.count()).toBe(0);
    });
  });

  describe('PATCH /me', () => {
    it('requires a token', async () => {
      await http().patch('/me').send({ name: 'X' }).expect(401);
    });

    it('refuses someone who has not created or joined an organization', async () => {
      await patchMe(await signAs(h.idp, 'newcomer'), { name: 'X' }).expect(403);
    });

    it('updates name and time zone and returns the profile', async () => {
      const token = await tokenFor('alice', 'participant');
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

    it('changes only the field that was sent', async () => {
      const token = await tokenFor('alice', 'participant');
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
      const response = await patchMe(await tokenFor('alice', 'participant'), body).expect(400);
      expect(response.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    });

    it.each(['role', 'email', 'organizationId', 'id', 'externalId'])(
      'refuses to change %s through the profile endpoint',
      async (field) => {
        const token = await tokenFor('alice', 'participant');
        await patchMe(token, { name: 'Ok', [field]: 'org_admin' }).expect(400);

        const stored = await h.prisma.user.findFirstOrThrow();
        expect(stored.role).toBe('participant');
        expect(stored.name).toBe('alice');
      },
    );

    it('only ever changes the caller, never another user', async () => {
      const aliceToken = await tokenFor('alice', 'participant');
      const bobToken = await tokenFor('bob', 'participant');

      await patchMe(aliceToken, { name: 'Alice Renamed', timezone: 'Asia/Tokyo' }).expect(200);

      expect((await getMe(bobToken)).body.user).toMatchObject({ name: 'bob', timezone: 'UTC' });
    });

    it('keeps users of other organizations apart, even with the same email', async () => {
      const other = await h.prisma.organization.create({ data: { name: 'Other Clinic' } });
      await tokenFor('twin', 'participant');
      const otherToken = await tokenFor('twin2', 'participant', { orgId: other.id });
      await h.prisma.user.updateMany({
        where: { externalId: 'idp|twin2' },
        data: { email: 'twin@example.com' },
      });

      const response = await getMe(otherToken).expect(200);
      expect(response.body.organization).toEqual({ id: other.id, name: 'Other Clinic' });
      expect(await h.prisma.user.count()).toBe(2);
    });
  });

  it('documents both routes in the OpenAPI spec', async () => {
    const response = await http().get('/docs-json').expect(200);
    expect(response.body.paths['/me']).toHaveProperty('get');
    expect(response.body.paths['/me']).toHaveProperty('patch');
  });
});
