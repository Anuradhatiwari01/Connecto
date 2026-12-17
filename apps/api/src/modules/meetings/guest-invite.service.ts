import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import type { GuestInviteDto } from './dto/guest.dto';
import { generateInviteToken } from './invite-token';
import { MeetingsService } from './meetings.service';
import { viewerOf } from './viewer';

/** How long a link works after the meeting's start (or after it is made, if that is later). */
const LINK_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Makes and revokes the invite link of an invitee who has no account (ADR-016). Only the
 * host or an organization admin may. The token is returned once; only its hash is kept, so
 * nobody with the database can rebuild a link.
 */
@Injectable()
export class GuestInviteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly meetings: MeetingsService,
  ) {}

  /** A new link for the invitee, replacing any earlier one. */
  async issue(principal: Principal, meetingId: string, email: string): Promise<GuestInviteDto> {
    const entry = await this.findInvitee(principal, meetingId, email);
    if (entry.userId) {
      throw new ConflictException('This invitee has an account and signs in instead');
    }

    const { token, hash } = generateInviteToken();
    const start = entry.meeting.scheduledAt?.getTime() ?? 0;
    const expiresAt = new Date(Math.max(Date.now(), start) + LINK_GRACE_MS);
    await this.prisma.meetingParticipant.update({
      where: { id: entry.id, organizationId: entry.organizationId },
      data: { inviteTokenHash: hash, inviteTokenExpiresAt: expiresAt, inviteTokenRevokedAt: null },
    });
    return { token, expiresAt: expiresAt.toISOString() };
  }

  /** Ends the link, and the guest's session at the next request. Safe to repeat. */
  async revoke(principal: Principal, meetingId: string, email: string): Promise<void> {
    const entry = await this.findInvitee(principal, meetingId, email);
    if (!entry.inviteTokenHash || entry.inviteTokenRevokedAt) {
      return;
    }
    await this.prisma.meetingParticipant.update({
      where: { id: entry.id, organizationId: entry.organizationId },
      data: { inviteTokenRevokedAt: new Date() },
    });
  }

  private async findInvitee(principal: Principal, meetingId: string, email: string) {
    const meeting = await this.meetings.findManageable(principal, viewerOf(principal), meetingId);
    if (meeting.status === 'cancelled' || meeting.status === 'ended') {
      throw new ConflictException(
        meeting.status === 'cancelled' ? 'The meeting was cancelled' : 'The meeting has ended',
      );
    }
    const entry = meeting.participants.find((p) => p.role !== 'host' && p.inviteEmail === email);
    if (!entry) {
      throw new NotFoundException('Invitee not found');
    }
    return { ...entry, meeting };
  }
}
