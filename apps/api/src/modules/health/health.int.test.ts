import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { RedisService } from '../../redis';
import { createTestApp } from '../../testing/create-test-app';

describe('health endpoints (integration)', () => {
  describe('with healthy dependencies', () => {
    let app: NestFastifyApplication;

    beforeAll(async () => {
      app = await createTestApp();
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /health/live returns 200', async () => {
      const response = await request(app.getHttpServer()).get('/health/live').expect(200);
      expect(response.body).toEqual({ status: 'ok' });
    });

    it('GET /health/ready returns 200 when PostgreSQL and Redis answer', async () => {
      const response = await request(app.getHttpServer()).get('/health/ready').expect(200);
      expect(response.body).toEqual({
        status: 'ok',
        checks: { database: 'up', redis: 'up', jobs: 'up' },
      });
    });

    it('publishes the OpenAPI spec with the health routes', async () => {
      const response = await request(app.getHttpServer()).get('/docs-json').expect(200);

      expect(response.body.openapi).toMatch(/^3\./);
      expect(response.body.info.title).toBe('Connecto API');
      expect(Object.keys(response.body.paths)).toEqual(
        expect.arrayContaining(['/health/live', '/health/ready']),
      );
    });

    it('serves Swagger UI at /docs', async () => {
      const response = await request(app.getHttpServer()).get('/docs').redirects(1).expect(200);
      expect(response.text).toContain('swagger-ui');
    });
  });

  describe('when Redis is down', () => {
    let app: NestFastifyApplication;

    beforeAll(async () => {
      app = await createTestApp({
        overrides: (builder) =>
          builder.overrideProvider(RedisService).useValue({
            ping: () => Promise.reject(new Error('ECONNREFUSED')),
            onModuleDestroy: () => Promise.resolve(),
          }),
      });
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /health/ready returns 503 and names the failing dependency', async () => {
      const response = await request(app.getHttpServer()).get('/health/ready').expect(503);
      expect(response.body).toEqual({
        status: 'unavailable',
        checks: { database: 'up', redis: 'down', jobs: 'up' },
      });
    });

    it('GET /health/live still returns 200', async () => {
      await request(app.getHttpServer()).get('/health/live').expect(200);
    });
  });
});
