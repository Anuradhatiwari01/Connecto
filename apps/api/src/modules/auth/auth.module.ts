import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet } from 'jose';

import type { AppEnv } from '../../config';
import { JWKS_RESOLVER, JwtVerifierService } from './jwt-verifier.service';

/**
 * Provides token verification. The guards themselves are registered globally in
 * AppModule, in one list, because their order (rate limit, authenticate,
 * authorize) matters.
 */
@Module({
  providers: [
    {
      provide: JWKS_RESOLVER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) =>
        // jose caches keys, refetches on an unknown key id, and rate limits that refetch.
        createRemoteJWKSet(new URL(config.get('AUTH_JWKS_URL', { infer: true })), {
          timeoutDuration: 3_000,
          cooldownDuration: 30_000,
          cacheMaxAge: 10 * 60_000,
        }),
    },
    JwtVerifierService,
  ],
  exports: [JwtVerifierService],
})
export class AuthModule {}
