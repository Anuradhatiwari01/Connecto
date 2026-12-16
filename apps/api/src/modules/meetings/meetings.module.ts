import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { LivekitModule } from '../livekit';
import { MeetingJoinService } from './meeting-join.service';
import { MeetingPresenceService } from './meeting-presence.service';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';

@Module({
  imports: [PrismaModule, LivekitModule],
  controllers: [MeetingsController],
  providers: [MeetingsService, MeetingJoinService, MeetingPresenceService],
  exports: [MeetingsService],
})
export class MeetingsModule {}
