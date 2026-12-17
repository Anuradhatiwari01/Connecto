import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { RedisModule } from '../../redis';
import { JobsModule } from '../jobs';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [PrismaModule, RedisModule, JobsModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
