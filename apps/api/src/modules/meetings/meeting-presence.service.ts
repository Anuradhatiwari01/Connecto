import { Injectable, type OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../../prisma';
import { type RoomEvent, RoomEventsService } from '../livekit';

/**
 * Keeps the meeting record in step with what LiveKit saw: when the room opened and closed, and
 * when each person came and went.
 *
 * Every update is order independent and repeatable (earliest or latest wins), so a redelivered
 * or late webhook can never move a value the wrong way. That is the idempotency guarantee:
 * there is no event log to keep in step.
 */
@Injectable()
export class MeetingPresenceService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roomEvents: RoomEventsService,
  ) {}

  onModuleInit(): void {
    this.roomEvents.subscribe((event) => this.apply(event));
  }

  async apply(event: RoomEvent): Promise<void> {
    // Unknown meetings are ignored: the room may belong to another deployment sharing LiveKit.
    const meeting = await this.prisma.meeting.findUnique({
      where: { id: event.meetingId },
      select: { id: true, organizationId: true },
    });
    if (!meeting) {
      return;
    }
    const { id, organizationId } = meeting;
    const at = event.occurredAt;

    switch (event.type) {
      case 'room_started':
        // Only a meeting that has not started yet. A late start event must not reopen an ended one.
        await this.prisma.meeting.updateMany({
          where: { id, organizationId, status: 'scheduled' },
          data: { status: 'live', startedAt: at },
        });
        return;
      case 'room_finished':
        await this.prisma.$executeRaw`
          UPDATE meetings
          SET status = 'ended', ended_at = ${at}::timestamptz(3),
              started_at = COALESCE(started_at, ${at}::timestamptz(3)), updated_at = now()
          WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid
            AND status IN ('scheduled', 'live')`;
        return;
      case 'participant_joined':
        // LEAST and GREATEST ignore NULL, so the first event simply sets the value.
        await this.prisma.$executeRaw`
          UPDATE meeting_participants
          SET joined_at = LEAST(joined_at, ${at}::timestamptz(3)),
              last_joined_at = GREATEST(last_joined_at, ${at}::timestamptz(3)),
              updated_at = now()
          WHERE meeting_id = ${id}::uuid AND organization_id = ${organizationId}::uuid
            AND (user_id = ${event.identity}::uuid OR id = ${event.identity}::uuid)`;
        return;
      case 'participant_left':
        await this.prisma.$executeRaw`
          UPDATE meeting_participants
          SET left_at = GREATEST(left_at, ${at}::timestamptz(3)), updated_at = now()
          WHERE meeting_id = ${id}::uuid AND organization_id = ${organizationId}::uuid
            AND (user_id = ${event.identity}::uuid OR id = ${event.identity}::uuid)`;
        return;
    }
  }
}
