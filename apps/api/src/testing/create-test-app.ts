import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';

import { AppModule } from '../app.module';
import { configureApp, createFastifyAdapter } from '../app.setup';

/**
 * Builds the real application against the test containers, with the same
 * pipes, filters and logger as production. Pass the result to Supertest
 * through `app.getHttpServer()`. Call `app.close()` when done.
 *
 * `overrides` lets a test replace a provider, for example to simulate a
 * dependency outage that cannot be caused safely in the shared containers.
 */
export async function createTestApp(
  overrides?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<NestFastifyApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const moduleRef = await (overrides ? overrides(builder) : builder).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter());
  configureApp(app);
  await app.init();
  // Fastify must finish registering routes before Supertest sends requests.
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
