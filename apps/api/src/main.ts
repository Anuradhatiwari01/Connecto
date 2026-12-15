import 'reflect-metadata';

import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { configureApp, createFastifyAdapter } from './app.setup';
import type { AppConfigService } from './config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, createFastifyAdapter(), {
    bufferLogs: true,
    // Throw on startup errors (such as invalid config) instead of aborting the process.
    abortOnError: false,
  });
  configureApp(app);

  const config = app.get<AppConfigService>(ConfigService);
  const port = config.get('API_PORT', { infer: true });
  const host = config.get('API_HOST', { infer: true });
  await app.listen(port, host);

  app.get(Logger).log(`API listening on ${host}:${port}`);
}

bootstrap().catch((error: unknown) => {
  // The logger may not exist yet (for example when config validation fails).
  const message = error instanceof Error ? error.message : 'Unknown startup error';
  process.stderr.write(`API failed to start. ${message}\n`);
  process.exit(1);
});
