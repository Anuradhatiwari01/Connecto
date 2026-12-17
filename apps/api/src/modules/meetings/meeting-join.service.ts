import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Meeting, type MeetingParticipant } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { LivekitTokenService } from '../livekit';
import type {
  JoinMeetingDto,
  JoinMeetingResponseDto,
  MemberWaitingDto,
} from './dto/join-meeting.dto';
import { normalizeJoinCode } from './join-code';
import { JoinPolicy } from './join-policy';
import { viewerOf } from './viewer';

type MeetingWithMyEntries = Meeting & { participants: MeetingParticipant[] };

/**
 * Decides whether the caller may enter a meeting, and only then asks the LiveKit
 * module for a token. Every refusal before the status checks is the same 404, so a
 * join code cannot be used to find out whether a meeting exists or who was invited.
 */
@Injectable()
export class MeetingJoinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly livekit: LivekitTokenService,
    private readonly policy: JoinPolicy,
  ) {}

  async join(
    principal: Principal,
    rawCode: string,
    input: JoinMeetingDto,
  ): Promise<JoinMeetingResponseDto | MemberWaitingDto> {
    const user = viewerOf(principal);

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
    this.policy.assertJoinable(meeting, isHost);
    if (!isHost) {
      await this.policy.assertPasscode(meeting, input.passcode);
      const admission = await this.policy.admission(meeting, entry, {
        name: user.name,
        guest: false,
      });
      if (admission === 'waiting' && entry) {
        return { status: 'waiting', meetingId: meeting.id, participantId: entry.id };
      }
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
      status: 'admitted',
      token: room.token,
      url: room.url,
      roomName: room.roomName,
      expiresAt: room.expiresAt.toISOString(),
      meetingId: meeting.id,
      role,
    };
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
