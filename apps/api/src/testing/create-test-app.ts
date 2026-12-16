import type { Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';

import { AppModule } from '../app.module';
import { configureApp, createFastifyAdapter } from '../app.setup';

export interface TestAppOptions {
  /** Extra controllers, for routes that only exist in tests. */
  controllers?: Type<unknown>[];
  /**
   * Replaces providers, for example to simulate a dependency outage that
   * cannot be caused safely in the shared containers, or to trust a test key set.
   */
  overrides?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/**
 * Builds the real application against the test containers, with the same
 * pipes, filters, guards and logger as production. Pass the result to Supertest
 * through `app.getHttpServer()`. Call `app.close()` when done.
 */
export async function createTestApp({
  controllers = [],
  overrides,
}: TestAppOptions = {}): Promise<NestFastifyApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule], controllers });
  const moduleRef = await (overrides ? overrides(builder) : builder).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter());
  configureApp(app);
  await app.init();
  // Fastify must finish registering routes before Supertest sends requests.
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
