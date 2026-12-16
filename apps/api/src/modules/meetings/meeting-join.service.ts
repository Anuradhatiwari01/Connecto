import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Meeting, type MeetingParticipant } from '@prisma/client';

import type { AppEnv } from '../../config';
import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { LivekitTokenService } from '../livekit';
import { UsersService } from '../users';
import type { JoinMeetingDto, JoinMeetingResponseDto } from './dto/join-meeting.dto';
import { normalizeJoinCode } from './join-code';
import { verifyPasscode } from './passcode';

/** Invitees may join this long before the scheduled start. The host may join at any time. */
const EARLY_JOIN_MS = 15 * 60 * 1000;

type MeetingWithMyEntries = Meeting & { participants: MeetingParticipant[] };

/**
 * Decides whether the caller may enter a meeting, and only then asks the LiveKit
 * module for a token. Every refusal before the status checks is the same 404, so a
 * join code cannot be used to find out whether a meeting exists or who was invited.
 */
@Injectable()
export class MeetingJoinService {
  private readonly passcodesEnabled: boolean;
  private readonly waitingRoomEnabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly livekit: LivekitTokenService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.passcodesEnabled = config.get('FEATURE_MEETING_PASSCODE', { infer: true });
    this.waitingRoomEnabled = config.get('FEATURE_WAITING_ROOM', { infer: true });
  }

  async join(
    principal: Principal,
    rawCode: string,
    input: JoinMeetingDto,
  ): Promise<JoinMeetingResponseDto> {
    const user = await this.users.findOrProvision(principal);

    // 1. Who may know this meeting exists: the host and invitees of the caller's organization.
    const code = normalizeJoinCode(rawCode);
    const meeting = code
      ? await this.prisma.meeting.findFirst({
          where: { joinCode: code, organizationId: user.organizationId },
          include: {
            participants: { where: { OR: [{ userId: user.id }, { inviteEmail: user.email }] } },
          },
        })
      : null;
    const isHost = meeting?.hostId === user.id;
    const entry = meeting ? pickEntry(meeting, user.id) : undefined;
    if (!meeting || (!isHost && !entry)) {
      throw new NotFoundException('Meeting not found');
    }

    // 2. The caller is allowed to know about it, so it is fine to say why they cannot join.
    this.assertJoinable(meeting, isHost);
    if (!isHost) {
      await this.assertPasscode(meeting, input.passcode);
      await this.assertAdmitted(entry);
    }

    // 3. Issue the token, then remember who this invitee turned out to be.
    if (entry && !entry.userId) {
      await this.linkInvitee(entry, user.id);
    }
    const role = isHost ? 'host' : 'participant';
    const room = await this.livekit.issueRoomToken({
      meetingId: meeting.id,
      identity: user.id,
      name: user.name,
      role,
    });
    return {
      token: room.token,
      url: room.url,
      roomName: room.roomName,
      expiresAt: room.expiresAt.toISOString(),
      meetingId: meeting.id,
      role,
    };
  }

  private assertJoinable(meeting: Meeting, isHost: boolean): void {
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
  private async assertPasscode(meeting: Meeting, passcode: string | undefined): Promise<void> {
    if (!this.passcodesEnabled || !meeting.passcodeHash) {
      return;
    }
    if (!passcode || !(await verifyPasscode(passcode, meeting.passcodeHash))) {
      throw new ForbiddenException('Incorrect passcode');
    }
  }

  /** The waiting room is a P1 feature. With the flag off everyone invited goes straight in. */
  private async assertAdmitted(entry: MeetingParticipant | undefined): Promise<void> {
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

  private async linkInvitee(entry: MeetingParticipant, userId: string): Promise<void> {
    try {
      await this.prisma.meetingParticipant.update({
        where: { id: entry.id, organizationId: entry.organizationId },
        data: { userId },
      });
    } catch (error) {
      // The user already has another entry in this meeting. Joining must not fail over bookkeeping.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        throw error;
      }
    }
  }
}

/** Prefer the entry already linked to the user over one matched by email. */
function pickEntry(meeting: MeetingWithMyEntries, userId: string): MeetingParticipant | undefined {
  return meeting.participants.find((p) => p.userId === userId) ?? meeting.participants[0];
}
