import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccessToken, type VideoGrant } from 'livekit-server-sdk';

import type { AppEnv } from '../../config';
import { roomNameForMeeting } from './room-name';

/**
 * What a participant may do in the room.
 * - host: publish, subscribe, and administer the room (mute or remove others).
 * - participant: publish and subscribe.
 * - observer: subscribe only. For read-only attendees.
 */
export type MediaRole = 'host' | 'participant' | 'observer';

export interface RoomTokenRequest {
  meetingId: string;
  /** Stable user id. LiveKit treats a second connection with the same identity as a reconnect. */
  identity: string;
  /** Display name shown to the other participants. */
  name: string;
  role: MediaRole;
}

export interface RoomToken {
  token: string;
  /** Where the client connects. */
  url: string;
  roomName: string;
  expiresAt: Date;
}

const ROLE_GRANTS: Record<
  MediaRole,
  Pick<VideoGrant, 'canPublish' | 'canSubscribe' | 'canPublishData' | 'roomAdmin'>
> = {
  host: { canPublish: true, canSubscribe: true, canPublishData: true, roomAdmin: true },
  participant: { canPublish: true, canSubscribe: true, canPublishData: true, roomAdmin: false },
  observer: { canPublish: false, canSubscribe: true, canPublishData: false, roomAdmin: false },
};

/**
 * Issues LiveKit access tokens. The only place that holds the LiveKit key and secret:
 * other modules decide who may join, then ask this service for a token. Nothing here
 * logs the key, the secret or a token.
 */
@Injectable()
export class LivekitTokenService {
  private readonly url: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly ttlSeconds: number;

  constructor(config: ConfigService<AppEnv, true>) {
    this.url = config.get('LIVEKIT_URL', { infer: true });
    this.apiKey = config.get('LIVEKIT_API_KEY', { infer: true });
    this.apiSecret = config.get('LIVEKIT_API_SECRET', { infer: true });
    this.ttlSeconds = config.get('LIVEKIT_TOKEN_TTL_SECONDS', { infer: true });
  }

  /**
   * A token that lets one identity join exactly one meeting's room, with rights set by
   * role. It cannot be used for any other room and expires after the configured TTL.
   * Call only after the caller's right to join has been checked.
   */
  async issueRoomToken(request: RoomTokenRequest): Promise<RoomToken> {
    const roomName = roomNameForMeeting(request.meetingId);
    const issuedAt = Date.now();

    const token = new AccessToken(this.apiKey, this.apiSecret, {
      identity: request.identity,
      name: request.name,
      ttl: this.ttlSeconds,
      // Other participants can read this, so it holds only what the UI needs.
      metadata: JSON.stringify({ role: request.role }),
    });
    token.addGrant({
      room: roomName,
      roomJoin: true,
      ...ROLE_GRANTS[request.role],
    });

    return {
      token: await token.toJwt(),
      url: this.url,
      roomName,
      expiresAt: new Date(issuedAt + this.ttlSeconds * 1000),
    };
  }
}
