import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { MeetingsModule } from '../meetings';
import { UsersModule } from '../users';
import { GoalsController } from './goals.controller';
import { GoalsService } from './goals.service';

@Module({
  imports: [PrismaModule, MeetingsModule, UsersModule],
  controllers: [GoalsController],
  providers: [GoalsService],
  exports: [GoalsService],
})
export class GoalsModule {}
