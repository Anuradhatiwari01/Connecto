import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { type Env, validateEnv } from './env.schema';

/** Typed access to validated configuration: `ConfigService<AppEnv, true>`. */
export type AppEnv = Env;
export type AppConfigService = ConfigService<AppEnv, true>;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      // The repository-root .env is found when the API runs from apps/api.
      envFilePath: ['.env', '../../.env'],
    }),
  ],
})
export class AppConfigModule {}
