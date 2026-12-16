import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';

import type { AppConfigService } from '../../config';

/** Values that must never reach a log line. */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          // Probes hit /health every few seconds. Logging each one drowns real traffic.
          autoLogging: {
            ignore: (req: { url?: string }) => req.url?.startsWith('/health') ?? false,
          },
          // The request id is assigned by the Fastify adapter (see app.setup.ts)
          // and reused here, so logs, responses and error bodies share one id.
          redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
          serializers: {
            // Log the path without the query string, which can carry tokens.
            req: (req: { id: string; method: string; url?: string }) => ({
              id: req.id,
              method: req.method,
              url: req.url?.split('?')[0],
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
        },
      }),
    }),
  ],
})
export class AppLoggerModule {}
