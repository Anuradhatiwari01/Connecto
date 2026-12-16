import type { IncomingMessage } from 'node:http';

import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';

import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { REQUEST_ID_HEADER, resolveRequestId } from './common/logging/request-id';
import { setupOpenApi } from './common/openapi/setup-openapi';
import type { AppEnv } from './config';
import { RedisIoAdapter } from './realtime';

const WEBHOOK_BODY_LIMIT_BYTES = 256 * 1024;

/** Fastify adapter that gives every request one id, returned in `x-request-id`. */
export function createFastifyAdapter(): FastifyAdapter {
  const adapter = new FastifyAdapter({
    genReqId: (req: IncomingMessage) => resolveRequestId(req.headers[REQUEST_ID_HEADER]),
  });
  // LiveKit posts JSON as application/webhook+json. The signature covers the exact bytes,
  // so hand the controller the body as a string instead of parsing it.
  adapter
    .getInstance()
    .addContentTypeParser(
      'application/webhook+json',
      { parseAs: 'string', bodyLimit: WEBHOOK_BODY_LIMIT_BYTES },
      (_request, body, done) => done(null, body),
    );
  adapter.getInstance().addHook('onSend', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });
  return adapter;
}

/**
 * Global behavior shared by the real server and by integration tests, so tests
 * exercise the same pipes, filters and logger as production.
 */
export function configureApp(app: NestFastifyApplication): void {
  const logger = app.get(Logger);
  app.useLogger(logger);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);
  app.useWebSocketAdapter(
    new RedisIoAdapter(
      app,
      config.get('REDIS_URL', { infer: true }),
      config.get('APP_BASE_URL', { infer: true }),
      logger,
    ),
  );
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost), logger));
  setupOpenApi(app);
  app.enableShutdownHooks();
}
