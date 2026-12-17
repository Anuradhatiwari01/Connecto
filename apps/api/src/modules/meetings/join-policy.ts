import { ConflictException, ForbiddenException, GoneException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Meeting, MeetingParticipant } from '@prisma/client';

import type { AppEnv } from '../../config';
import { PrismaService } from '../../prisma';
import { verifyPasscode } from './passcode';

/** Invitees may join this long before the scheduled start. The host may join at any time. */
const EARLY_JOIN_MS = 15 * 60 * 1000;

/**
 * The rules for entering a meeting that are the same for everyone who is not the host: the
 * meeting's state, the passcode and the waiting room. Members and guests both pass through
 * here, so a guest link can never be a way around a check a member would face.
 */
@Injectable()
export class JoinPolicy {
  private readonly passcodesEnabled: boolean;
  private readonly waitingRoomEnabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.passcodesEnabled = config.get('FEATURE_MEETING_PASSCODE', { infer: true });
    this.waitingRoomEnabled = config.get('FEATURE_WAITING_ROOM', { infer: true });
  }

  assertJoinable(meeting: Meeting, isHost: boolean): void {
    if (meeting.status === 'cancelled') {
      throw new GoneException('This meeting was cancelled');
    }
    if (meeting.status === 'ended') {
      throw new GoneException('This meeting has ended');
    }
    if (!isHost && meeting.scheduledAt) {
      const opensAt = new Date(meeting.scheduledAt.getTime() - EARLY_JOIN_MS);
      if (Date.now() < opensAt.getTime()) {
        throw new ConflictException(`The meeting opens at ${opensAt.toISOString()}`);
      }
    }
  }

  /** Passcodes are a P1 feature. With the flag off nothing is checked or stored. */
  async assertPasscode(meeting: Meeting, passcode: string | undefined): Promise<void> {
    if (!this.passcodesEnabled || !meeting.passcodeHash) {
      return;
    }
    if (!passcode || !(await verifyPasscode(passcode, meeting.passcodeHash))) {
      throw new ForbiddenException('Incorrect passcode');
    }
  }

  /** The waiting room is a P1 feature. With the flag off everyone invited goes straight in. */
  async assertAdmitted(entry: MeetingParticipant | undefined): Promise<void> {
    if (!this.waitingRoomEnabled || !entry || entry.admissionStatus === 'admitted') {
      return;
    }
    if (entry.admissionStatus === 'denied') {
      throw new ForbiddenException('The host did not admit you to this meeting');
    }
    if (entry.admissionStatus === null) {
      await this.prisma.meetingParticipant.update({
        where: { id: entry.id, organizationId: entry.organizationId },
        data: { admissionStatus: 'waiting' },
      });
    }
    throw new ForbiddenException('Waiting for the host to admit you');
  }
}
