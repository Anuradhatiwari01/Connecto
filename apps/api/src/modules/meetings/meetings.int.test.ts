import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { MeetingStatus, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../../prisma';
import { createTestIdp, type TestIdp } from '../../testing/auth-fixtures';
import { createTestApp } from '../../testing/create-test-app';
import { seedUser, signAs } from '../../testing/identity';
import { resetDatabase } from '../../testing/reset-database';
import { JWKS_RESOLVER } from '../auth/jwt-verifier.service';

const HOUR = 60 * 60 * 1000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR);

describe('meetings (integration)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let idp: TestIdp;
  let orgId: string;

  const http = () => request(app.getHttpServer());

  /** Creates the account (so the person is a member of the organization) and signs a token. */
  const tokenFor = async (
    name: string,
    role: UserRole,
    options: { orgId?: string; claims?: Record<string, unknown> } = {},
  ) => {
    await seedUser(prisma, { name, role, organizationId: options.orgId ?? orgId });
    return signAs(idp, name, options.claims);
  };

  const hostToken = () => tokenFor('host', 'host');
  const guestToken = () => tokenFor('guest', 'participant');

  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const create = (token: string, body: object) =>
    http().post('/meetings').set(auth(token)).send(body);
  const list = (token: string, query = '') => http().get(`/meetings${query}`).set(auth(token));
  const get = (token: string, id: string) => http().get(`/meetings/${id}`).set(auth(token));

  /** Inserts a meeting directly, for states the API cannot create yet (ended, long past). */
  async function seedMeeting(options: {
    hostEmail?: string;
    title?: string;
    scheduledAt?: Date | null;
    status?: MeetingStatus;
    organizationId?: string;
  }) {
    const host = await prisma.user.findFirstOrThrow({
      where: { email: options.hostEmail ?? 'host@example.com' },
    });
    const organizationId = options.organizationId ?? host.organizationId;
    return prisma.meeting.create({
      data: {
        organizationId,
        hostId: host.id,
        title: options.title ?? 'Seeded',
        joinCode: `seed-${Math.random().toString(36).slice(2, 10)}`,
        scheduledAt: options.scheduledAt ?? null,
        status: options.status ?? 'scheduled',
        participants: {
          create: [{ organizationId, userId: host.id, inviteEmail: host.email, role: 'host' }],
        },
      },
    });
  }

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

  describe('POST /meetings', () => {
    it('requires a token', async () => {
      await http().post('/meetings').send({ title: 'X' }).expect(401);
    });

    it('refuses a participant', async () => {
      await create(await guestToken(), { title: 'Mine now' }).expect(403);
      expect(await prisma.meeting.count()).toBe(0);
    });

    it('creates an instant meeting with a join code and link', async () => {
      const response = await create(await hostToken(), { title: '  Intake call ' }).expect(201);

      expect(response.body).toMatchObject({
        title: 'Intake call',
        scheduledAt: null,
        status: 'scheduled',
        isHost: true,
        participants: [{ email: 'host@example.com', role: 'host' }],
      });
      expect(response.body.joinCode).toMatch(/^([a-z2-7]{4}-){3}[a-z2-7]{4}$/);
      expect(response.body.joinUrl).toBe(`http://localhost:3000/join/${response.body.joinCode}`);
    });

    it('lets an organization admin create meetings', async () => {
      await create(await tokenFor('admin', 'org_admin'), { title: 'Admin call' }).expect(201);
    });

    it('stores the meeting under the host and their organization', async () => {
      await create(await hostToken(), { title: 'Scoped' }).expect(201);

      const meeting = await prisma.meeting.findFirstOrThrow({ include: { host: true } });
      expect(meeting.organizationId).toBe(orgId);
      expect(meeting.host.email).toBe('host@example.com');
    });

    it('schedules a meeting and records invitees, lowercased and deduplicated', async () => {
      const when = inHours(48).toISOString();
      const response = await create(await hostToken(), {
        title: 'Planning',
        scheduledAt: when,
        invitees: [
          'Guest@Example.com',
          'guest@example.com',
          ' other@example.com ',
          'host@example.com',
        ],
      }).expect(201);

      expect(response.body.scheduledAt).toBe(when);
      expect(response.body.participants.map((p: { email: string }) => p.email).sort()).toEqual([
        'guest@example.com',
        'host@example.com',
        'other@example.com',
      ]);
      expect(await prisma.meetingParticipant.count()).toBe(3);
    });

    it('accepts a time with a UTC offset and stores the same instant', async () => {
      const iso = `${new Date(Date.now() + 24 * HOUR).toISOString().slice(0, 19)}+05:30`;
      const created = await create(await hostToken(), { title: 'Offset', scheduledAt: iso }).expect(
        201,
      );

      expect(new Date(created.body.scheduledAt).getTime()).toBe(new Date(iso).getTime());
    });

    it('refuses a meeting scheduled more than two years ahead', async () => {
      const response = await create(await hostToken(), {
        title: 'Far away',
        scheduledAt: '2999-01-01T09:30:00+05:30',
      }).expect(400);
      expect(response.body.message).toContain('two years');
    });

    it('gives every meeting a different join code', async () => {
      const token = await hostToken();
      const codes = await Promise.all(
        Array.from({ length: 5 }, () =>
          create(token, { title: 'Many' }).then((r) => r.body.joinCode),
        ),
      );
      expect(new Set(codes).size).toBe(5);
    });

    it.each([
      ['no title', {}],
      ['a blank title', { title: '   ' }],
      ['a title over 200 characters', { title: 'x'.repeat(201) }],
      ['a title that is not a string', { title: 7 }],
      ['a date that is not a date', { title: 'T', scheduledAt: 'tomorrow' }],
      ['a date without a UTC offset', { title: 'T', scheduledAt: '2999-01-01T09:30:00' }],
      [
        'a date in the past',
        { title: 'T', scheduledAt: new Date(Date.now() - 2 * HOUR).toISOString() },
      ],
      ['an invalid invitee email', { title: 'T', invitees: ['not-an-email'] }],
      ['invitees that are not a list', { title: 'T', invitees: 'a@example.com' }],
      [
        'more than 50 invitees',
        { title: 'T', invitees: Array.from({ length: 51 }, (_, i) => `u${i}@example.com`) },
      ],
      [
        'a field the client may not set',
        { title: 'T', hostId: '0192f6a0-0000-7000-8000-000000000001' },
      ],
      [
        'an organization id',
        { title: 'T', organizationId: '0192f6a0-0000-7000-8000-000000000001' },
      ],
      ['a status', { title: 'T', status: 'ended' }],
      ['a join code of their own', { title: 'T', joinCode: 'aaaa-bbbb-cccc-dddd' }],
    ])('rejects %s with 400', async (_label, body) => {
      await create(await hostToken(), body).expect(400);
      expect(await prisma.meeting.count()).toBe(0);
    });
  });

  describe('GET /meetings/:id', () => {
    it('requires a token', async () => {
      await http().get('/meetings/0192f6a0-0000-7000-8000-000000000001').expect(401);
    });

    it('shows the host everyone who was invited', async () => {
      const token = await hostToken();
      const { body } = await create(token, {
        title: 'Roster',
        invitees: ['guest@example.com', 'other@example.com'],
      }).expect(201);

      const response = await get(token, body.id).expect(200);
      expect(response.body.participants).toHaveLength(3);
      expect(response.body.isHost).toBe(true);
    });

    it('shows an invitee the meeting and only their own entry', async () => {
      const { body } = await create(await hostToken(), {
        title: 'Private roster',
        invitees: ['guest@example.com', 'other@example.com'],
      }).expect(201);

      const response = await get(await guestToken(), body.id).expect(200);
      expect(response.body).toMatchObject({ id: body.id, isHost: false, joinCode: body.joinCode });
      expect(response.body.participants).toEqual([
        {
          id: expect.any(String),
          email: 'guest@example.com',
          role: 'participant',
          name: null,
          joinedAt: null,
          leftAt: null,
        },
      ]);
      expect(JSON.stringify(response.body)).not.toContain('other@example.com');
    });

    it('answers 404 to a colleague who was not invited', async () => {
      const { body } = await create(await hostToken(), { title: 'Closed' }).expect(201);
      await get(await guestToken(), body.id).expect(404);
    });

    it('answers 404 to a user of another organization, even with an invited email', async () => {
      const { body } = await create(await hostToken(), {
        title: 'Cross org',
        invitees: ['guest@example.com'],
      }).expect(201);
      const other = await prisma.organization.create({ data: { name: 'Other' } });

      await get(await tokenFor('guest', 'participant', { orgId: other.id }), body.id).expect(404);
    });

    it('answers 404 to a host of another organization', async () => {
      const { body } = await create(await hostToken(), { title: 'Mine' }).expect(201);
      const other = await prisma.organization.create({ data: { name: 'Other' } });

      await get(await tokenFor('rival', 'host', { orgId: other.id }), body.id).expect(404);
    });

    it('answers 404 for an unknown id and 400 for a malformed one', async () => {
      const token = await hostToken();
      await get(token, '0192f6a0-0000-7000-8000-00000000dead').expect(404);
      await get(token, 'not-a-uuid').expect(400);
    });

    it('does not tell a stranger the difference between missing and forbidden', async () => {
      const { body } = await create(await hostToken(), { title: 'Closed' }).expect(201);
      const token = await guestToken();

      const forbidden = await get(token, body.id);
      const missing = await get(token, '0192f6a0-0000-7000-8000-00000000dead');
      expect(forbidden.body.message).toBe(missing.body.message);
    });
  });

  describe('GET /meetings', () => {
    it('requires a token', async () => {
      await http().get('/meetings').expect(401);
    });

    it('returns only meetings you host or are invited to, in your organization', async () => {
      const host = await hostToken();
      const guest = await guestToken();
      await create(host, { title: 'Mine', invitees: ['guest@example.com'] }).expect(201);
      await create(host, { title: 'Not for guest' }).expect(201);
      const other = await prisma.organization.create({ data: { name: 'Other' } });
      const rival = await tokenFor('rival', 'host', { orgId: other.id });
      await create(rival, { title: 'Other org', invitees: ['guest@example.com'] }).expect(201);

      const guestList = await list(guest).expect(200);
      expect(guestList.body.items.map((m: { title: string }) => m.title)).toEqual(['Mine']);
      const hostList = await list(host).expect(200);
      expect(hostList.body.items.map((m: { title: string }) => m.title).sort()).toEqual([
        'Mine',
        'Not for guest',
      ]);
    });

    it('includes participants, with an invitee seeing only their own entry', async () => {
      const host = await hostToken();
      await create(host, {
        title: 'With roster',
        invitees: ['guest@example.com', 'other@example.com'],
      }).expect(201);

      const asHost = (await list(host).expect(200)).body.items[0];
      expect(asHost).toMatchObject({ isHost: true, joinUrl: expect.any(String) });
      expect(asHost.participants).toHaveLength(3);

      const asGuest = (await list(await guestToken()).expect(200)).body.items[0];
      expect(asGuest.participants.map((p: { email: string }) => p.email)).toEqual([
        'guest@example.com',
      ]);
    });

    it('pages through everything exactly once with a cursor', async () => {
      const host = await hostToken();
      for (let i = 0; i < 7; i += 1) {
        await create(host, { title: `M${i}`, scheduledAt: inHours(1 + i).toISOString() }).expect(
          201,
        );
      }

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const query: string = `?limit=3${cursor ? `&cursor=${cursor}` : ''}`;
        const { body } = await list(host, query).expect(200);
        seen.push(...body.items.map((m: { title: string }) => m.title));
        cursor = body.nextCursor;
        pages += 1;
      } while (cursor);

      expect(pages).toBe(3);
      expect(seen).toEqual(['M6', 'M5', 'M4', 'M3', 'M2', 'M1', 'M0']); // latest first
    });

    it('does not skip or repeat meetings that share a start time', async () => {
      const host = await hostToken();
      await create(host, { title: 'provision' }).expect(201);
      const sameTime = inHours(5);
      for (let i = 0; i < 6; i += 1) {
        await seedMeeting({ title: `Tie${i}`, scheduledAt: sameTime });
      }

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = `?when=upcoming&limit=2${cursor ? `&cursor=${cursor}` : ''}`;
        const { body } = await list(host, query).expect(200);
        seen.push(...body.items.map((m: { id: string }) => m.id));
        cursor = body.nextCursor;
      } while (cursor);

      expect(new Set(seen).size).toBe(7);
      expect(seen).toHaveLength(7);
    });

    it('splits upcoming (soonest first) from past (latest first), instant meetings included', async () => {
      const host = await hostToken();
      await create(host, { title: 'provision' }).expect(201);
      await prisma.meeting.deleteMany();
      await seedMeeting({ title: 'Soon', scheduledAt: inHours(2) });
      await seedMeeting({ title: 'Later', scheduledAt: inHours(30) });
      await seedMeeting({ title: 'Running', scheduledAt: inHours(-1), status: 'live' });
      await seedMeeting({ title: 'Instant', scheduledAt: null });
      await seedMeeting({ title: 'Last week', scheduledAt: inHours(-24 * 7), status: 'ended' });
      await seedMeeting({ title: 'Yesterday', scheduledAt: inHours(-24), status: 'ended' });
      await seedMeeting({ title: 'Called off', scheduledAt: inHours(10), status: 'cancelled' });
      await seedMeeting({ title: 'Never held', scheduledAt: inHours(-48) });

      const titles = async (query: string) =>
        (await list(host, query).expect(200)).body.items.map((m: { title: string }) => m.title);

      // Soonest start first. The instant meeting starts when it was created, which is now.
      expect(await titles('?when=upcoming')).toEqual(['Running', 'Instant', 'Soon', 'Later']);
      // Latest start first.
      expect(await titles('?when=past')).toEqual([
        'Called off',
        'Yesterday',
        'Never held',
        'Last week',
      ]);
      expect((await titles('')).length).toBe(8);
    });

    it.each([
      ['limit 0', '?limit=0'],
      ['limit over the maximum', '?limit=51'],
      ['a limit that is not a number', '?limit=many'],
      ['an unknown filter', '?when=sometime'],
      ['a garbage cursor', '?cursor=garbage'],
      ['an injection attempt as cursor', `?cursor=${encodeURIComponent("1' OR 1=1 --")}`],
      ['an unknown query parameter', '?organizationId=x'],
    ])('rejects %s with 400', async (_label, query) => {
      await list(await hostToken(), query).expect(400);
    });
  });

  it('documents the meetings routes in the OpenAPI spec', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    expect(body.paths['/meetings']).toHaveProperty('post');
    expect(body.paths['/meetings']).toHaveProperty('get');
    expect(body.paths['/meetings/{id}']).toHaveProperty('get');
  });
});
