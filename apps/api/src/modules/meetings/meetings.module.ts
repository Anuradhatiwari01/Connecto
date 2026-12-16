import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { LivekitModule } from '../livekit';
import { UsersModule } from '../users';
import { MeetingJoinService } from './meeting-join.service';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';

@Module({
  imports: [PrismaModule, UsersModule, LivekitModule],
  controllers: [MeetingsController],
  providers: [MeetingsService, MeetingJoinService],
  exports: [MeetingsService],
})
export class MeetingsModule {}
