import type { Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';

import { AppModule } from '../app.module';
import { configureApp, createFastifyAdapter } from '../app.setup';

/** Counts nothing and blocks nothing, so one test's requests never throttle another's. */
const unlimitedStorage = {
  increment: () =>
    Promise.resolve({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }),
};

export interface TestAppOptions {
  /**
   * Keep the real rate limits. Off by default: tests share one process and one client
   * address, so real limits would make unrelated tests fail. Turn on to test throttling.
   */
  rateLimit?: boolean;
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
  rateLimit = false,
  overrides,
}: TestAppOptions = {}): Promise<NestFastifyApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule], controllers });
  if (!rateLimit) {
    builder = builder.overrideProvider(ThrottlerStorage).useValue(unlimitedStorage);
  }
  const moduleRef = await (overrides ? overrides(builder) : builder).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter());
  configureApp(app);
  await app.init();
  // Fastify must finish registering routes before Supertest sends requests.
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
