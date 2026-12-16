import { Module } from '@nestjs/common';

import { LivekitTokenService } from './livekit-token.service';

@Module({
  providers: [LivekitTokenService],
  exports: [LivekitTokenService],
})
export class LivekitModule {}
