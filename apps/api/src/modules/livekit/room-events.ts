import { Injectable, Logger } from '@nestjs/common';

/** What the rest of the application needs to know about a LiveKit room. Times are LiveKit's. */
export type RoomEvent =
  | { type: 'room_started' | 'room_finished'; meetingId: string; occurredAt: Date }
  | {
      type: 'participant_joined' | 'participant_left';
      meetingId: string;
      /** The identity the token was issued for: a Connecto user id. */
      identity: string;
      occurredAt: Date;
    };

export type RoomEventHandler = (event: RoomEvent) => Promise<void>;

/**
 * Hands verified room events to whichever modules care, without the livekit module
 * knowing about them. A handler that throws is logged and skipped, so one feature's
 * bug never stops another feature from seeing the event.
 */
@Injectable()
export class RoomEventsService {
  private readonly logger = new Logger(RoomEventsService.name);
  private readonly handlers = new Set<RoomEventHandler>();

  subscribe(handler: RoomEventHandler): void {
    this.handlers.add(handler);
  }

  /** Resolves when every handler has finished. Never rejects. */
  async publish(event: RoomEvent): Promise<void> {
    await Promise.all(
      [...this.handlers].map(async (handler) => {
        try {
          await handler(event);
        } catch (error) {
          this.logger.error(
            `A handler failed for ${event.type}: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
      }),
    );
  }
}
