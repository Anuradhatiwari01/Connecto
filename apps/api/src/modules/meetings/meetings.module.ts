import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { LivekitModule } from '../livekit';
import { UsersModule } from '../users';
import { MeetingAccessService } from './meeting-access.service';
import { MeetingJoinService } from './meeting-join.service';
import { MeetingPresenceService } from './meeting-presence.service';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';

@Module({
  imports: [PrismaModule, LivekitModule, UsersModule],
  controllers: [MeetingsController],
  providers: [MeetingsService, MeetingJoinService, MeetingPresenceService, MeetingAccessService],
  exports: [MeetingsService, MeetingAccessService],
})
export class MeetingsModule {}
