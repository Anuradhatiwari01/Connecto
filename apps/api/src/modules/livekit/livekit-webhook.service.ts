import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WebhookReceiver, type WebhookEvent } from 'livekit-server-sdk';

import type { AppEnv } from '../../config';
import { RoomEventsService, type RoomEvent } from './room-events';
import { meetingIdFromRoomName } from './room-name';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Verifies LiveKit's signed webhooks and turns the ones we use into room events. */
@Injectable()
export class LivekitWebhookService {
  private readonly logger = new Logger(LivekitWebhookService.name);
  private readonly receiver: WebhookReceiver;

  constructor(
    config: ConfigService<AppEnv, true>,
    private readonly events: RoomEventsService,
  ) {
    this.receiver = new WebhookReceiver(
      config.get('LIVEKIT_API_KEY', { infer: true }),
      config.get('LIVEKIT_API_SECRET', { infer: true }),
    );
  }

  /**
   * `rawBody` must be the exact bytes LiveKit sent: the signature covers a hash of them.
   * Nothing in the body is used before the signature checks out.
   */
  async handle(rawBody: string, authorization: string | undefined): Promise<void> {
    if (!authorization) {
      throw new UnauthorizedException();
    }
    let webhook: WebhookEvent;
    try {
      webhook = await this.receiver.receive(rawBody, authorization);
    } catch {
      this.logger.warn('Rejected a LiveKit webhook that failed verification');
      throw new UnauthorizedException();
    }

    const event = toRoomEvent(webhook);
    if (event) {
      await this.events.publish(event);
    }
  }
}

function toRoomEvent(webhook: WebhookEvent): RoomEvent | null {
  const meetingId = meetingIdFromRoomName(webhook.room?.name ?? '');
  if (!meetingId) {
    return null;
  }
  const occurredAt = new Date(Number(webhook.createdAt) * 1000);
  if (Number.isNaN(occurredAt.getTime())) {
    return null;
  }

  switch (webhook.event) {
    case 'room_started':
    case 'room_finished':
      return { type: webhook.event, meetingId, occurredAt };
    case 'participant_joined':
    case 'participant_left': {
      // Egress and other service participants have identities that are not user ids.
      const identity = webhook.participant?.identity ?? '';
      return UUID.test(identity)
        ? { type: webhook.event, meetingId, identity: identity.toLowerCase(), occurredAt }
        : null;
    }
    default:
      return null;
  }
}
