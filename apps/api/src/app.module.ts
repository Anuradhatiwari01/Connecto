import { Module } from '@nestjs/common';

import { AppLoggerModule } from './common/logging/logging.module';
import { AppConfigModule } from './config';
import { HealthModule } from './modules/health';
import { PrismaModule } from './prisma';

@Module({
  imports: [AppConfigModule, AppLoggerModule, PrismaModule, HealthModule],
})
export class AppModule {}
