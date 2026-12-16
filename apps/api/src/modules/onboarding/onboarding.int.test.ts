import { describe, expect, it } from 'vitest';

import { signAs } from '../../testing/identity';
import { helpers, useApp } from '../../testing/meeting-harness';

describe('onboarding (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor } = helpers(h);

  const createOrg = (token: string, body: object = { name: 'Riverside Clinic' }) =>
    http().post('/organizations').set(auth(token)).send(body);
  const me = (token: string) => http().get('/me').set(auth(token));

  /** An admin of the seeded organization who has invited `email`. */
  async function invite(email: string, role = 'participant') {
    const admin = await tokenFor('admin', 'org_admin');
    await http()
      .post('/organizations/me/invitations')
      .set(auth(admin))
      .send({ email, role })
      .expect(201);
    return admin;
  }

  describe('POST /organizations', () => {
    it('requires a token', async () => {
      await http().post('/organizations').send({ name: 'X' }).expect(401);
    });

    it('creates the organization and makes the caller its admin', async () => {
      const token = await signAs(h.idp, 'founder');
      const response = await createOrg(token).expect(201);

      expect(response.body.organization).toEqual({
        id: expect.any(String),
        name: 'Riverside Clinic',
      });
      expect(response.body.user).toMatchObject({
        email: 'founder@example.com',
        name: 'founder',
        role: 'org_admin',
      });

      const profile = (await me(token).expect(200)).body;
      expect(profile.user.role).toBe('org_admin');
      expect(profile.organization.name).toBe('Riverside Clinic');
    });

    it('lets the new admin use admin routes straight away', async () => {
      const token = await signAs(h.idp, 'founder');
      await createOrg(token).expect(201);

      await http().get('/organizations/me/members').set(auth(token)).expect(200);
    });

    it('trims the organization name', async () => {
      const response = await createOrg(await signAs(h.idp, 'founder'), {
        name: '  Clinic  ',
      }).expect(201);
      expect(response.body.organization.name).toBe('Clinic');
    });

    it('falls back to the email name when the token has no name', async () => {
      const token = await h.idp.sign({
        claims: { sub: 'idp|noname', email: 'dr.who@example.com', email_verified: true },
      });
      const response = await createOrg(token).expect(201);

      expect(response.body.user.name).toBe('dr.who');
    });

    it.each([
      ['a missing name', {}],
      ['a blank name', { name: '   ' }],
      ['a name over 100 characters', { name: 'x'.repeat(101) }],
      ['a name that is not a string', { name: 7 }],
      ['unknown fields', { name: 'Ok', role: 'org_admin' }],
    ])('rejects %s with 400 and creates nothing', async (_label, body) => {
      await createOrg(await signAs(h.idp, 'founder'), body).expect(400);

      expect(await h.prisma.organization.count({ where: { name: { not: 'Clinic' } } })).toBe(0);
      expect(await h.prisma.user.count()).toBe(0);
    });

    it('refuses an email that is not verified, and creates nothing', async () => {
      const token = await signAs(h.idp, 'founder', { email_verified: false });
      const response = await createOrg(token).expect(403);

      expect(response.body.message).toMatch(/verify your email/i);
      expect(await h.prisma.user.count()).toBe(0);
    });

    it('refuses a token with no email at all', async () => {
      const token = await h.idp.sign({ claims: { sub: 'idp|ghost' } });
      await createOrg(token).expect(403);
    });

    it('answers 409 for someone who already has an account', async () => {
      const token = await tokenFor('alice', 'participant');
      await createOrg(token).expect(409);

      expect(await h.prisma.organization.count()).toBe(1);
    });

    it('creates exactly one organization when the same person submits twice at once', async () => {
      const token = await signAs(h.idp, 'founder');
      const results = await Promise.all([createOrg(token), createOrg(token), createOrg(token)]);

      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
      expect(await h.prisma.user.count({ where: { externalId: 'idp|founder' } })).toBe(1);
      // The seeded "Clinic" plus the one created. Losers rolled back, leaving no orphans.
      expect(await h.prisma.organization.count()).toBe(2);
    });

    it('gives two founders separate organizations', async () => {
      await createOrg(await signAs(h.idp, 'one'), { name: 'One' }).expect(201);
      await createOrg(await signAs(h.idp, 'two'), { name: 'Two' }).expect(201);

      const orgs = await h.prisma.user.findMany({ select: { organizationId: true } });
      expect(new Set(orgs.map((o) => o.organizationId)).size).toBe(2);
    });
  });

  describe('accepting an invitation', () => {
    it('joins the inviting organization with the invited role on the first request', async () => {
      await invite('newbie@example.com', 'host');
      const token = await signAs(h.idp, 'newbie');

      const response = await me(token).expect(200);
      expect(response.body.organization.id).toBe(h.orgId());
      expect(response.body.user).toMatchObject({ email: 'newbie@example.com', role: 'host' });
    });

    it('lets the new member use the API with the invited role', async () => {
      await invite('newbie@example.com', 'host');
      const token = await signAs(h.idp, 'newbie');

      await http().post('/meetings').set(auth(token)).send({ title: 'Check-in' }).expect(201);
    });

    it('marks the invitation accepted so it leaves the pending list', async () => {
      const admin = await invite('newbie@example.com');
      await me(await signAs(h.idp, 'newbie')).expect(200);

      const list = await http().get('/organizations/me/invitations').set(auth(admin)).expect(200);
      expect(list.body.data).toEqual([]);
    });

    it('matches the email without regard to case', async () => {
      await invite('newbie@example.com');
      const token = await signAs(h.idp, 'newbie', { email: 'NewBie@Example.COM' });

      expect((await me(token).expect(200)).body.user).not.toBeNull();
    });

    it('does not accept for an email that is not verified', async () => {
      await invite('newbie@example.com');
      const token = await signAs(h.idp, 'newbie', { email_verified: false });

      expect((await me(token).expect(200)).body).toEqual({ user: null, organization: null });
      expect(await h.prisma.user.count({ where: { externalId: 'idp|newbie' } })).toBe(0);
    });

    it('ignores an expired invitation', async () => {
      await invite('newbie@example.com');
      await h.prisma.organizationInvitation.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      expect((await me(await signAs(h.idp, 'newbie')).expect(200)).body.user).toBeNull();
    });

    it('does not apply to a different email', async () => {
      await invite('newbie@example.com');

      expect((await me(await signAs(h.idp, 'other')).expect(200)).body.user).toBeNull();
    });

    it('takes the oldest invitation when several organizations invited the same person', async () => {
      await invite('newbie@example.com', 'host');
      const second = await h.prisma.organization.create({ data: { name: 'Second' } });
      await h.prisma.organizationInvitation.create({
        data: {
          organizationId: second.id,
          email: 'newbie@example.com',
          role: 'org_admin',
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });

      const response = await me(await signAs(h.idp, 'newbie')).expect(200);
      expect(response.body.organization.id).toBe(h.orgId());
      expect(response.body.user.role).toBe('host');
    });

    it('joins once when the first requests arrive in parallel', async () => {
      await invite('newbie@example.com');
      const token = await signAs(h.idp, 'newbie');
      const results = await Promise.all([me(token), me(token), me(token), me(token)]);

      expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
      expect(results.every((r) => r.body.user?.email === 'newbie@example.com')).toBe(true);
      expect(await h.prisma.user.count({ where: { externalId: 'idp|newbie' } })).toBe(1);
    });

    it('never attaches an invitation to an existing account that holds the email', async () => {
      await invite('newbie@example.com');
      // Another identity already owns this email in the inviting organization.
      await h.prisma.user.create({
        data: {
          externalId: 'idp|squatter',
          organizationId: h.orgId(),
          email: 'newbie@example.com',
          name: 'Squatter',
        },
      });

      const response = await me(await signAs(h.idp, 'newbie')).expect(200);
      expect(response.body).toEqual({ user: null, organization: null });
      expect(
        await h.prisma.user.findUniqueOrThrow({ where: { externalId: 'idp|squatter' } }),
      ).toMatchObject({
        role: 'participant',
      });
    });

    it('makes POST /organizations answer 409 for an invited person', async () => {
      await invite('newbie@example.com');

      await createOrg(await signAs(h.idp, 'newbie')).expect(409);
    });
  });
});
