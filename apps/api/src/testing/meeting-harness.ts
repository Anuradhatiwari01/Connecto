import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { jwtVerify } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';

import { PrismaService } from '../prisma';
import { JWKS_RESOLVER } from '../modules/auth/jwt-verifier.service';
import { createTestIdp, type TestIdp } from './auth-fixtures';
import { createTestApp } from './create-test-app';
import { resetDatabase } from './reset-database';

export const MINUTE = 60 * 1000;
export const inMinutes = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

export interface Harness {
  app: NestFastifyApplication;
  prisma: PrismaService;
  idp: TestIdp;
  orgId: () => string;
}

/** Boots the app with a throwaway identity provider and a fresh organization per test. */
export function useApp(options: { rateLimit?: boolean } = {}): Harness {
  const harness = {} as Harness;
  let orgId = '';
  harness.orgId = () => orgId;

  beforeAll(async () => {
    harness.idp = await createTestIdp();
    harness.app = await createTestApp({
      rateLimit: options.rateLimit,
      overrides: (builder) => builder.overrideProvider(JWKS_RESOLVER).useValue(harness.idp.jwks),
    });
    harness.prisma = harness.app.get(PrismaService);
  });

  afterAll(async () => {
    await harness.app.close();
  });

  beforeEach(async () => {
    await resetDatabase(harness.prisma);
    orgId = (await harness.prisma.organization.create({ data: { name: 'Clinic' } })).id;
  });

  return harness;
}

export function helpers(h: Harness) {
  const http = () => request(h.app.getHttpServer());
  const tokenFor = (name: string, role: string, claims: Record<string, unknown> = {}) =>
    h.idp.sign({
      claims: {
        sub: `idp|${name}`,
        org_id: h.orgId(),
        role,
        email: `${name}@example.com`,
        name,
        ...claims,
      },
    });
  const hostToken = () => tokenFor('host', 'host');
  const guestToken = () => tokenFor('guest', 'participant');
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  /** A meeting made through the API, hosted by `host` and inviting `guest`. */
  async function createMeeting(body: Record<string, unknown> = {}) {
    const response = await http()
      .post('/meetings')
      .set(auth(await hostToken()))
      .send({ title: 'Consultation', invitees: ['guest@example.com'], ...body })
      .expect(201);
    return response.body as { id: string; joinCode: string };
  }
  const join = (token: string, code: string, body: object = {}) =>
    http()
      .post(`/meetings/${encodeURIComponent(code)}/join`)
      .set(auth(token))
      .send(body);

  return { http, tokenFor, hostToken, guestToken, auth, createMeeting, join };
}

/** Verifies a LiveKit token the way the media server would. */
export async function decodeRoomToken(token: string) {
  const { payload } = await jwtVerify(
    token,
    new TextEncoder().encode(process.env.LIVEKIT_API_SECRET),
    { issuer: process.env.LIVEKIT_API_KEY },
  );
  return payload as typeof payload & { video: Record<string, unknown>; name: string };
}
