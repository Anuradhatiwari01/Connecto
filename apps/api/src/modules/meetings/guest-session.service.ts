import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma';
import type { GuestClaims, GuestPrincipal, GuestResolver } from '../auth';

/**
 * Checks a verified guest credential against the database on every request, so revoking the
 * link, removing the invitee or the invitee signing in as a member ends the guest's access at once.
 */
@Injectable()
export class GuestSessionService implements GuestResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(claims: GuestClaims): Promise<GuestPrincipal | null> {
    const entry = await this.prisma.meetingParticipant.findFirst({
      where: {
        id: claims.participantId,
        meetingId: claims.meetingId,
        userId: null,
        inviteTokenHash: { not: null },
        inviteTokenRevokedAt: null,
        guestName: { not: null },
      },
      select: {
        id: true,
        meetingId: true,
        organizationId: true,
        guestName: true,
        meeting: { select: { organizationId: true } },
      },
    });
    // The invitee row and its meeting must be in the same organization.
    if (!entry?.guestName || entry.meeting.organizationId !== entry.organizationId) {
      return null;
    }
    return {
      participantId: entry.id,
      meetingId: entry.meetingId,
      organizationId: entry.organizationId,
      name: entry.guestName,
    };
  }
}
