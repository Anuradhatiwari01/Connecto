import { Module } from '@nestjs/common';

import { AppLoggerModule } from './common/logging/logging.module';
import { AppConfigModule } from './config';
import { PrismaModule } from './prisma';

@Module({
  imports: [AppConfigModule, AppLoggerModule, PrismaModule],
})
export class AppModule {}
