import { Injectable } from '@nestjs/common';
import type { MeetingStatus } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { viewerOf, visibleTo } from './viewer';

/** What another module may know about a caller's relationship to a meeting. */
export interface MeetingAccess {
  meetingId: string;
  status: MeetingStatus;
  isHost: boolean;
  /** False while the caller is waiting in, or was refused by, the waiting room. */
  admitted: boolean;
}

/**
 * The meetings module's answer to "may this person take part in this meeting?", for modules
 * such as chat that must not read the meetings tables themselves.
 */
@Injectable()
export class MeetingAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Null for a meeting that does not exist, is in another organization, or does not include the caller. */
  async find(principal: Principal, meetingId: string): Promise<MeetingAccess | null> {
    const user = viewerOf(principal);
    const meeting = await this.prisma.meeting.findFirst({
      where: { id: meetingId, organizationId: user.organizationId, ...visibleTo(user) },
      select: {
        id: true,
        status: true,
        hostId: true,
        participants: {
          where: { OR: [{ userId: user.id }, { inviteEmail: user.email }] },
          select: { userId: true, admissionStatus: true },
        },
      },
    });
    if (!meeting) {
      return null;
    }
    const isHost = meeting.hostId === user.id;
    // Prefer the entry already linked to the user over one matched by email.
    const entry = meeting.participants.find((p) => p.userId === user.id) ?? meeting.participants[0];
    const refused = entry?.admissionStatus === 'waiting' || entry?.admissionStatus === 'denied';
    return { meetingId: meeting.id, status: meeting.status, isHost, admitted: isHost || !refused };
  }
}
