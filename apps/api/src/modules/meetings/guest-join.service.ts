import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../prisma';
import { GuestCredentialService } from '../auth';
import { LivekitTokenService } from '../livekit';
import type { GuestJoinDto, GuestJoinResponseDto, GuestWaitingDto } from './dto/guest.dto';
import { hashInviteToken } from './invite-token';
import { JoinPolicy } from './join-policy';

/**
 * Lets someone without an account into one meeting with an invite link (ADR-016). Every
 * refusal about the token is the same 404 as for an unknown meeting, so a token cannot be used
 * to learn anything. After that the meeting's own rules apply exactly as they do for a member.
 * Names and tokens are never logged.
 */
@Injectable()
export class GuestJoinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly livekit: LivekitTokenService,
    private readonly credentials: GuestCredentialService,
    private readonly policy: JoinPolicy,
  ) {}

  async join(input: GuestJoinDto): Promise<GuestJoinResponseDto | GuestWaitingDto> {
    const entry = await this.prisma.meetingParticipant.findUnique({
      where: { inviteTokenHash: hashInviteToken(input.token) },
      include: { meeting: true },
    });
    const usable =
      entry !== null &&
      entry.userId === null &&
      entry.role === 'participant' &&
      entry.inviteTokenRevokedAt === null &&
      entry.inviteTokenExpiresAt !== null &&
      entry.inviteTokenExpiresAt.getTime() > Date.now() &&
      // The row and its meeting are in one organization. A mismatch means bad data, never a join.
      entry.organizationId === entry.meeting.organizationId;
    if (!usable) {
      throw new NotFoundException('Meeting not found');
    }

    // The token proves they were invited, so it is fine to say why they cannot join yet.
    const { meeting } = entry;
    this.policy.assertJoinable(meeting, false);
    await this.policy.assertPasscode(meeting, input.passcode);

    // The name is saved first: the host sees it in the waiting list, and the credential needs it.
    await this.prisma.meetingParticipant.update({
      where: { id: entry.id, organizationId: entry.organizationId },
      data: { guestName: input.name },
    });
    const admission = await this.policy.admission(meeting, entry, {
      name: input.name,
      guest: true,
    });
    if (admission === 'waiting') {
      // No media token yet, but the credential lets the guest hear when the host decides.
      const credential = await this.credentials.issue({
        participantId: entry.id,
        meetingId: meeting.id,
      });
      return {
        status: 'waiting',
        meetingId: meeting.id,
        guestToken: credential.token,
        guestTokenExpiresAt: credential.expiresAt.toISOString(),
        participantId: entry.id,
      };
    }
    const room = await this.livekit.issueRoomToken({
      meetingId: meeting.id,
      identity: entry.id,
      name: input.name,
      role: 'participant',
    });
    const credential = await this.credentials.issue({
      participantId: entry.id,
      meetingId: meeting.id,
    });
    return {
      status: 'admitted',
      token: room.token,
      url: room.url,
      roomName: room.roomName,
      expiresAt: room.expiresAt.toISOString(),
      meetingId: meeting.id,
      role: 'participant',
      guestToken: credential.token,
      guestTokenExpiresAt: credential.expiresAt.toISOString(),
      participantId: entry.id,
    };
  }
}
