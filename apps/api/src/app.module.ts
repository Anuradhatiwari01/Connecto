import { Module } from '@nestjs/common';

import { AppLoggerModule } from './common/logging/logging.module';
import { AppConfigModule } from './config';

@Module({
  imports: [AppConfigModule, AppLoggerModule],
})
export class AppModule {}
