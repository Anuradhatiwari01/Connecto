import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

describe('members (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor } = helpers(h);

  const list = (token: string, query = '') =>
    http().get(`/organizations/me/members${query}`).set(auth(token));
  const setRole = (token: string, userId: string, role: string) =>
    http().patch(`/organizations/me/members/${userId}`).set(auth(token)).send({ role });
  const idOf = async (name: string) =>
    (await h.prisma.user.findFirstOrThrow({ where: { name } })).id;

  describe('permissions', () => {
    it.each([['participant'], ['host']] as const)('refuses a %s', async (role) => {
      const token = await tokenFor('someone', role);

      await list(token).expect(403);
      await setRole(token, await idOf('someone'), 'org_admin').expect(403);
    });

    it('requires a token', async () => {
      await http().get('/organizations/me/members').expect(401);
    });
  });

  describe('GET', () => {
    it('lists the members of the callers organization only', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      await tokenFor('alice', 'participant');
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      await tokenFor('outsider', 'org_admin', { orgId: other.id });

      const response = await list(admin).expect(200);
      expect(response.body.data.map((m: { name: string }) => m.name).sort()).toEqual([
        'admin',
        'alice',
      ]);
      expect(response.body.nextCursor).toBeNull();
      expect(response.body.data[0]).toEqual({
        id: expect.any(String),
        email: expect.any(String),
        name: expect.any(String),
        role: expect.any(String),
        createdAt: expect.any(String),
      });
    });

    it('pages with a cursor without repeating or skipping anyone', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      for (const name of ['a1', 'a2', 'a3', 'a4']) await tokenFor(name, 'participant');

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const query: string = `?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
        const response = await list(admin, query).expect(200);
        seen.push(...response.body.data.map((m: { id: string }) => m.id));
        cursor = response.body.nextCursor;
        pages += 1;
      } while (cursor);

      expect(pages).toBe(3);
      expect(new Set(seen).size).toBe(5);
    });

    it.each(['?limit=0', '?limit=101', '?limit=abc', '?cursor=not-a-uuid'])(
      'rejects %s with 400',
      async (query) => {
        await list(await tokenFor('admin', 'org_admin'), query).expect(400);
      },
    );

    it('never exposes the identity provider id', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const response = await list(admin).expect(200);

      expect(JSON.stringify(response.body)).not.toContain('idp|');
    });
  });

  describe('PATCH', () => {
    it('changes a role, and the member sees it on their next request', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const alice = await tokenFor('alice', 'participant');
      await http().post('/meetings').set(auth(alice)).send({ title: 'x' }).expect(403);

      const response = await setRole(admin, await idOf('alice'), 'host').expect(200);

      expect(response.body).toMatchObject({ name: 'alice', role: 'host' });
      await http().post('/meetings').set(auth(alice)).send({ title: 'x' }).expect(201);
    });

    it('allows an admin to step down when another admin exists', async () => {
      const first = await tokenFor('first', 'org_admin');
      await tokenFor('second', 'org_admin');

      await setRole(first, await idOf('first'), 'host').expect(200);
    });

    it('refuses to demote the last admin', async () => {
      const admin = await tokenFor('admin', 'org_admin');

      const response = await setRole(admin, await idOf('admin'), 'participant').expect(409);
      expect(response.body.message).toMatch(/at least one admin/i);
      expect((await h.prisma.user.findFirstOrThrow({ where: { name: 'admin' } })).role).toBe(
        'org_admin',
      );
    });

    it('leaves one admin when two admins demote each other at the same time', async () => {
      const first = await tokenFor('first', 'org_admin');
      const second = await tokenFor('second', 'org_admin');
      const [firstId, secondId] = [await idOf('first'), await idOf('second')];

      const results = await Promise.all([
        setRole(first, secondId, 'participant'),
        setRole(second, firstId, 'participant'),
      ]);

      // The loser is refused either by the last-admin rule (409) or, if the first demotion
      // landed before its request was authorized, because it is no longer an admin (403).
      const statuses = results.map((r) => r.status).sort();
      expect(statuses[0]).toBe(200);
      expect([403, 409]).toContain(statuses[1]);
      expect(await h.prisma.user.count({ where: { role: 'org_admin' } })).toBe(1);
    });

    it('allows setting the same role again', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      await setRole(admin, await idOf('admin'), 'org_admin').expect(200);
    });

    it('answers 404 for a member of another organization and changes nothing', async () => {
      const admin = await tokenFor('admin', 'org_admin');
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      await tokenFor('outsider', 'participant', { orgId: other.id });

      await setRole(admin, await idOf('outsider'), 'org_admin').expect(404);
      expect((await h.prisma.user.findFirstOrThrow({ where: { name: 'outsider' } })).role).toBe(
        'participant',
      );
    });

    it('answers 400 for a malformed id or an unknown role, and 404 for an unknown member', async () => {
      const admin = await tokenFor('admin', 'org_admin');

      await setRole(admin, 'nope', 'host').expect(400);
      await setRole(admin, await idOf('admin'), 'superuser').expect(400);
      await setRole(admin, '0192f6a0-0000-7000-8000-000000000009', 'host').expect(404);
    });
  });
});
