import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { AppModule } from '../app.module';
import { configureApp, createFastifyAdapter } from '../app.setup';

/**
 * Builds the real application against the test containers, with the same
 * pipes, filters and logger as production. Pass the result to Supertest
 * through `app.getHttpServer()`. Call `app.close()` when done.
 */
export async function createTestApp(): Promise<NestFastifyApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter());
  configureApp(app);
  await app.init();
  // Fastify must finish registering routes before Supertest sends requests.
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
