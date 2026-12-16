import { Module } from '@nestjs/common';

import { LivekitRoomService } from './livekit-room.service';
import { LivekitTokenService } from './livekit-token.service';
import { LivekitWebhookController } from './livekit-webhook.controller';
import { LivekitWebhookService } from './livekit-webhook.service';
import { RoomEventsService } from './room-events';

@Module({
  controllers: [LivekitWebhookController],
  providers: [LivekitTokenService, LivekitRoomService, LivekitWebhookService, RoomEventsService],
  exports: [LivekitTokenService, LivekitRoomService, RoomEventsService],
})
export class LivekitModule {}
