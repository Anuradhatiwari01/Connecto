import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from './prisma';
import { createTestApp } from './testing/create-test-app';

describe('application (integration)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('wires PrismaService to the test database', async () => {
    const rows = await app.get(PrismaService).$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
    expect(rows[0]?.ok).toBe(1);
  });

  it('answers an unknown route with the typed error body and a request id', async () => {
    const response = await request(app.getHttpServer())
      .get('/does-not-exist')
      .set('x-request-id', 'trace-abc12345')
      .expect(404);

    expect(response.headers['x-request-id']).toBe('trace-abc12345');
    expect(response.body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      requestId: 'trace-abc12345',
    });
  });

  it('generates a request id when the caller sends none', async () => {
    const response = await request(app.getHttpServer()).get('/does-not-exist').expect(404);

    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });
});
