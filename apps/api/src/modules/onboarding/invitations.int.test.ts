import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

describe('invitations (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor } = helpers(h);

  const create = (token: string, body: object) =>
    http().post('/organizations/me/invitations').set(auth(token)).send(body);
  const list = (token: string) => http().get('/organizations/me/invitations').set(auth(token));
  const revoke = (token: string, id: string) =>
    http().delete(`/organizations/me/invitations/${id}`).set(auth(token));

  describe('permissions', () => {
    it.each([['participant'], ['host']] as const)('refuses a %s on every route', async (role) => {
      const token = await tokenFor('someone', role);
      const id = '0192f6a0-0000-7000-8000-000000000001';

      await create(token, { email: 'a@example.com' }).expect(403);
      await list(token).expect(403);
      await revoke(token, id).expect(403);
    });

    it('requires a token', async () => {
      await http().get('/organizations/me/invitations').expect(401);
    });
  });

  describe('POST', () => {
    it('invites by email with a default role of participant and a 14 day expiry', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const response = await create(admin, { email: 'new@example.com' }).expect(201);

      expect(response.body).toMatchObject({ email: 'new@example.com', role: 'participant' });
      const days = (Date.parse(response.body.expiresAt) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(13.9);
      expect(days).toBeLessThanOrEqual(14);
    });

    it('lowercases and trims the address, and accepts a role', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const response = await create(admin, { email: '  New@Example.COM ', role: 'host' }).expect(
        201,
      );

      expect(response.body).toMatchObject({ email: 'new@example.com', role: 'host' });
    });

    it('renews rather than duplicates when the address is invited again', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const first = await create(admin, { email: 'new@example.com' }).expect(201);
      await h.prisma.organizationInvitation.updateMany({
        data: { expiresAt: new Date(Date.now() + 1000) },
      });
      const second = await create(admin, { email: 'new@example.com', role: 'host' }).expect(201);

      expect(second.body.id).toBe(first.body.id);
      expect(second.body.role).toBe('host');
      expect(Date.parse(second.body.expiresAt)).toBeGreaterThan(Date.now() + 13 * 86_400_000);
      expect(await h.prisma.organizationInvitation.count()).toBe(1);
    });

    it('answers 409 when the person is already a member', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      await tokenFor('alice', 'participant');

      await create(admin, { email: 'alice@example.com' }).expect(409);
      expect(await h.prisma.organizationInvitation.count()).toBe(0);
    });

    it.each([
      ['no email', {}],
      ['an invalid email', { email: 'not-an-email' }],
      ['an email over 254 characters', { email: `${'a'.repeat(250)}@example.com` }],
      ['an unknown role', { email: 'a@example.com', role: 'superuser' }],
      ['unknown fields', { email: 'a@example.com', organizationId: 'x' }],
    ])('rejects %s with 400', async (_label, body) => {
      const admin = await tokenFor('admin', 'org_admin');
      await create(admin, body).expect(400);
    });
  });

  describe('GET', () => {
    it('lists pending invitations, newest first', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      await create(admin, { email: 'one@example.com' }).expect(201);
      await create(admin, { email: 'two@example.com', role: 'host' }).expect(201);

      const response = await list(admin).expect(200);
      expect(response.body.data.map((i: { email: string }) => i.email)).toEqual([
        'two@example.com',
        'one@example.com',
      ]);
    });

    it('hides expired invitations', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      await create(admin, { email: 'old@example.com' }).expect(201);
      await h.prisma.organizationInvitation.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      expect((await list(admin).expect(200)).body.data).toEqual([]);
    });

    it('never shows another organization invitations', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      await h.prisma.organizationInvitation.create({
        data: {
          organizationId: other.id,
          email: 'x@example.com',
          expiresAt: new Date(Date.now() + 1e9),
        },
      });

      expect((await list(admin).expect(200)).body.data).toEqual([]);
    });
  });

  describe('DELETE', () => {
    it('revokes an invitation so it no longer works', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const { body } = await create(admin, { email: 'new@example.com' }).expect(201);

      await revoke(admin, body.id).expect(204);

      expect((await list(admin)).body.data).toEqual([]);
      const token = await h.idp.sign({
        claims: { sub: 'idp|new', email: 'new@example.com', email_verified: true },
      });
      expect((await http().get('/me').set(auth(token)).expect(200)).body.user).toBeNull();
    });

    it('answers 404 for an unknown or malformed id', async () => {
      const admin = await tokenFor('admin', 'org_admin');

      await revoke(admin, '0192f6a0-0000-7000-8000-000000000009').expect(404);
      await revoke(admin, 'nope').expect(400);
    });

    it('cannot revoke another organization invitation', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      const foreign = await h.prisma.organizationInvitation.create({
        data: {
          organizationId: other.id,
          email: 'x@example.com',
          expiresAt: new Date(Date.now() + 1e9),
        },
      });

      await revoke(admin, foreign.id).expect(404);
      expect(await h.prisma.organizationInvitation.count()).toBe(1);
    });
  });
});
