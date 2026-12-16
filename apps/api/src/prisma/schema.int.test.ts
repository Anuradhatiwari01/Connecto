import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { resetDatabase } from '../testing/reset-database';

// Behavior of the real migrations against a real PostgreSQL.
describe('database schema (integration)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: inject('testDatabaseUrl') });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  async function createMeeting() {
    const organization = await prisma.organization.create({ data: { name: 'Clinic' } });
    const host = await prisma.user.create({
      data: {
        organizationId: organization.id,
        externalId: 'idp|host',
        email: 'host@example.com',
        name: 'Host',
        role: 'host',
      },
    });
    const meeting = await prisma.meeting.create({
      data: {
        organizationId: organization.id,
        hostId: host.id,
        title: 'First session',
        joinCode: 'join-code-0001',
      },
    });
    return { organization, host, meeting };
  }

  it('applies defaults for an instant meeting and a new user', async () => {
    const { host, meeting } = await createMeeting();

    expect(host.timezone).toBe('UTC');
    expect(meeting.status).toBe('scheduled');
    expect(meeting.scheduledAt).toBeNull();
    expect(meeting.passcodeHash).toBeNull();
  });

  it('rejects a duplicate join code', async () => {
    const { organization, host } = await createMeeting();

    await expect(
      prisma.meeting.create({
        data: {
          organizationId: organization.id,
          hostId: host.id,
          title: 'Other',
          joinCode: 'join-code-0001',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects the same invite email twice for one meeting', async () => {
    const { organization, meeting } = await createMeeting();
    const invite = {
      organizationId: organization.id,
      meetingId: meeting.id,
      inviteEmail: 'guest@example.com',
    };

    await prisma.meetingParticipant.create({ data: invite });
    await expect(prisma.meetingParticipant.create({ data: invite })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('rejects a participant with neither a user nor an invite email', async () => {
    const { organization, meeting } = await createMeeting();

    await expect(
      prisma.meetingParticipant.create({
        data: { organizationId: organization.id, meetingId: meeting.id },
      }),
    ).rejects.toThrow();
  });

  it('refuses to delete an organization that still has users', async () => {
    const { organization } = await createMeeting();

    await expect(
      prisma.organization.delete({ where: { id: organization.id } }),
    ).rejects.toMatchObject({
      code: 'P2003',
    });
  });

  it('removes participants when their meeting is deleted', async () => {
    const { organization, meeting } = await createMeeting();
    await prisma.meetingParticipant.create({
      data: {
        organizationId: organization.id,
        meetingId: meeting.id,
        inviteEmail: 'guest@example.com',
      },
    });

    await prisma.meeting.delete({ where: { id: meeting.id } });

    expect(await prisma.meetingParticipant.count()).toBe(0);
  });

  it('starts each test from an empty database', async () => {
    expect(await prisma.organization.count()).toBe(0);
  });
});
