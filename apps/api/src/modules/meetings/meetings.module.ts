import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { AuthModule, GUEST_RESOLVER } from '../auth';
import { LivekitModule } from '../livekit';
import { UsersModule } from '../users';
import { GuestInviteService } from './guest-invite.service';
import { GuestInvitesController } from './guest-invites.controller';
import { GuestJoinController } from './guest-join.controller';
import { GuestJoinService } from './guest-join.service';
import { GuestSessionService } from './guest-session.service';
import { HostControlsController } from './host-controls.controller';
import { HostControlsService } from './host-controls.service';
import { JoinPolicy } from './join-policy';
import { MeetingAccessService } from './meeting-access.service';
import { MeetingJoinService } from './meeting-join.service';
import { MeetingPresenceService } from './meeting-presence.service';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';
import { WaitingRoomController } from './waiting-room.controller';
import { WaitingRoomService } from './waiting-room.service';

@Module({
  imports: [PrismaModule, LivekitModule, UsersModule, AuthModule],
  controllers: [
    MeetingsController,
    GuestJoinController,
    GuestInvitesController,
    WaitingRoomController,
    HostControlsController,
  ],
  providers: [
    MeetingsService,
    MeetingJoinService,
    JoinPolicy,
    WaitingRoomService,
    HostControlsService,
    GuestInviteService,
    GuestJoinService,
    GuestSessionService,
    // Auth defines the contract for turning a guest credential into a guest; this module owns the tables.
    { provide: GUEST_RESOLVER, useExisting: GuestSessionService },
    MeetingPresenceService,
    MeetingAccessService,
  ],
  exports: [
    MeetingsService,
    MeetingAccessService,
    GuestInviteService,
    WaitingRoomService,
    GUEST_RESOLVER,
  ],
})
export class MeetingsModule {}
