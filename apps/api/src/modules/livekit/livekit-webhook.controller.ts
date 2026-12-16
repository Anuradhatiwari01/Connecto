import { Body, Controller, Headers, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { Public } from '../auth';
import { LivekitWebhookService } from './livekit-webhook.service';

/**
 * Called by the LiveKit server, not by users, so it is public in the auth sense: the signature
 * is the credential. Excluded from the OpenAPI docs because it is internal.
 */
@ApiExcludeController()
@Controller('webhooks/livekit')
export class LivekitWebhookController {
  constructor(private readonly webhooks: LivekitWebhookService) {}

  @Post()
  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  async receive(
    @Body() rawBody: string,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<{ ok: true }> {
    await this.webhooks.handle(typeof rawBody === 'string' ? rawBody : '', authorization);
    return { ok: true };
  }
}
