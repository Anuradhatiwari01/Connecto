import { Module } from '@nestjs/common';

import { LivekitTokenService } from './livekit-token.service';
import { LivekitWebhookController } from './livekit-webhook.controller';
import { LivekitWebhookService } from './livekit-webhook.service';
import { RoomEventsService } from './room-events';

@Module({
  controllers: [LivekitWebhookController],
  providers: [LivekitTokenService, LivekitWebhookService, RoomEventsService],
  exports: [LivekitTokenService, RoomEventsService],
})
export class LivekitModule {}
