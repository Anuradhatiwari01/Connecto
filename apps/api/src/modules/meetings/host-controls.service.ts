import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { MeetingParticipant } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { LivekitRoomService, RoomControlUnavailableError } from '../livekit';
import { findHostedMeeting } from './hosted-meeting';
import { viewerOf } from './viewer';

type HostAction = 'mute' | 'request-camera-off' | 'remove';

/**
 * The host's actions on someone in the call (FR-5.2). The person must be an attendee of this meeting
 * first, so a host can only act on people in their own meeting and organization. The media server
 * does the work; a removal also refuses the person here, so a new join is turned away.
 */
@Injectable()
export class HostControlsService {
  private readonly logger = new Logger(HostControlsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: LivekitRoomService,
  ) {}

  mute(principal: Principal, meetingId: string, identity: string): Promise<void> {
    return this.act(principal, meetingId, identity, 'mute', () =>
      this.rooms.muteMicrophone(meetingId, identity),
    );
  }

  requestCameraOff(principal: Principal, meetingId: string, identity: string): Promise<void> {
    return this.act(principal, meetingId, identity, 'request-camera-off', () =>
      this.rooms.requestCameraOff(meetingId, identity),
    );
  }

  remove(principal: Principal, meetingId: string, identity: string): Promise<void> {
    return this.act(principal, meetingId, identity, 'remove', async (target) => {
      // Refused first, so the person cannot rejoin even if the disconnect has to be retried.
      await this.prisma.meetingParticipant.update({
        where: { id: target.id, organizationId: target.organizationId },
        data: { admissionStatus: 'denied' },
      });
      await this.rooms.removeParticipant(meetingId, identity);
    });
  }

  private async act(
    principal: Principal,
    meetingId: string,
    identity: string,
    action: HostAction,
    perform: (target: MeetingParticipant) => Promise<void>,
  ): Promise<void> {
    const host = viewerOf(principal);
    const meeting = await findHostedMeeting(this.prisma, principal, meetingId);
    if (meeting.status === 'cancelled' || meeting.status === 'ended') {
      throw new ConflictException('The meeting is not in progress');
    }
    if (identity === host.id) {
      throw new ForbiddenException('You cannot do this to yourself');
    }
    // The host's own row has the host role, so it is never a target.
    const target = await this.prisma.meetingParticipant.findFirst({
      where: {
        meetingId: meeting.id,
        organizationId: meeting.organizationId,
        role: 'participant',
        OR: [{ userId: identity }, { id: identity }],
      },
    });
    if (!target) {
      throw new NotFoundException('Participant not found');
    }
    try {
      await perform(target);
    } catch (error) {
      if (error instanceof RoomControlUnavailableError) {
        throw new ServiceUnavailableException('The media server could not be reached. Try again.');
      }
      throw error;
    }
    this.logger.log(`Host action ${action} in meeting ${meeting.id} by ${host.id} on ${identity}`);
  }
}
