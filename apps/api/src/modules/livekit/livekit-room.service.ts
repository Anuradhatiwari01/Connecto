import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HOST_CAMERA_OFF_REQUEST_TOPIC } from '@connecto/shared';
import { DataPacket_Kind, RoomServiceClient, TrackSource, TwirpError } from 'livekit-server-sdk';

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
    const room = roomNameForMeeting(meetingId);
    await this.control(room, () => this.client.deleteRoom(room));
  }

  /** Mutes the person's microphone. Someone not in the call, or with no microphone on, has nothing to mute. */
  async muteMicrophone(meetingId: string, identity: string): Promise<void> {
    const room = roomNameForMeeting(meetingId);
    await this.control(room, async () => {
      const participant = await this.client.getParticipant(room, identity);
      const microphone = participant.tracks.find((track) => track.source === TrackSource.MICROPHONE);
      if (microphone) {
        await this.client.mutePublishedTrack(room, identity, microphone.sid, true);
      }
    });
  }

  /** Sends the person a request to turn their camera off. Their app decides what to do with it. */
  async requestCameraOff(meetingId: string, identity: string): Promise<void> {
    const room = roomNameForMeeting(meetingId);
    await this.control(room, () =>
      this.client.sendData(room, new Uint8Array(), DataPacket_Kind.RELIABLE, {
        destinationIdentities: [identity],
        topic: HOST_CAMERA_OFF_REQUEST_TOPIC,
      }),
    );
  }

  /** Disconnects the person from the call. Someone not in the call is already removed. */
  async removeParticipant(meetingId: string, identity: string): Promise<void> {
    const room = roomNameForMeeting(meetingId);
    await this.control(room, () => this.client.removeParticipant(room, identity));
  }

  /**
   * Runs one request to the media server. A 404 means the room or the person is already gone,
   * which is the state the caller wanted. Any other failure is logged and reported as unavailable.
   */
  private async control(room: string, request: () => Promise<void>): Promise<void> {
    try {
      await withTimeout(request(), REQUEST_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof TwirpError && error.status === 404) {
        return;
      }
      this.logger.warn(
        `Media request for room ${room} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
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
