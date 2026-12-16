import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RoomServiceClient, TwirpError } from 'livekit-server-sdk';

import type { AppEnv } from '../../config';
import { roomNameForMeeting } from './room-name';

const REQUEST_TIMEOUT_MS = 5_000;

/** LiveKit could not be asked to change the room, so nothing about the room is known to have changed. */
export class RoomControlUnavailableError extends Error {
  constructor() {
    super('The media server could not be reached');
    this.name = 'RoomControlUnavailableError';
  }
}

/** Controls rooms on the media server. Like the token service, it holds the key pair so nobody else needs it. */
@Injectable()
export class LivekitRoomService {
  private readonly logger = new Logger(LivekitRoomService.name);
  private readonly client: RoomServiceClient;

  constructor(config: ConfigService<AppEnv, true>) {
    // The client URL is the server's HTTP address. The configured one is the browser's WebSocket address.
    const httpUrl = config.get('LIVEKIT_URL', { infer: true }).replace(/^ws/, 'http');
    this.client = new RoomServiceClient(
      httpUrl,
      config.get('LIVEKIT_API_KEY', { infer: true }),
      config.get('LIVEKIT_API_SECRET', { infer: true }),
    );
  }

  /**
   * Closes the meeting's room, which disconnects everyone in it. A room that does not exist
   * (nobody ever joined, or it already closed) counts as closed.
   */
  async closeRoom(meetingId: string): Promise<void> {
    const name = roomNameForMeeting(meetingId);
    try {
      await withTimeout(this.client.deleteRoom(name), REQUEST_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof TwirpError && error.status === 404) {
        return;
      }
      this.logger.warn(
        `Could not close room ${name}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new RoomControlUnavailableError();
    }
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
