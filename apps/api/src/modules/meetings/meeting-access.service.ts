import { Injectable } from '@nestjs/common';
import type { MeetingStatus } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Actor, GuestPrincipal, Principal } from '../auth';
import { viewerOf, visibleTo } from './viewer';

/** What another module may know about a caller's relationship to a meeting. */
export interface MeetingAccess {
  meetingId: string;
  status: MeetingStatus;
  isHost: boolean;
  /** False while the caller is waiting in, or was refused by, the waiting room. */
  admitted: boolean;
  /** The caller's invitee row, or null for a host who has none. It is what the waiting room tracks. */
  participantId: string | null;
  /** Null until the waiting room has touched the caller. */
  admission: 'waiting' | 'admitted' | 'denied' | null;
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
          select: { id: true, userId: true, admissionStatus: true },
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
    return {
      meetingId: meeting.id,
      status: meeting.status,
      isHost,
      admitted: isHost || !refused,
      participantId: entry?.id ?? null,
      admission: entry?.admissionStatus ?? null,
    };
  }

  /** Access for whoever is calling: a member, or a guest. */
  findForActor(actor: Actor, meetingId: string): Promise<MeetingAccess | null> {
    return actor.kind === 'member'
      ? this.find(actor.principal, meetingId)
      : this.findForGuest(actor.guest, meetingId);
  }

  /**
   * A guest's access: only to the one meeting their link was for. Null for any other meeting id,
   * so a guest cannot tell another meeting exists.
   */
  async findForGuest(guest: GuestPrincipal, meetingId: string): Promise<MeetingAccess | null> {
    if (guest.meetingId !== meetingId) {
      return null;
    }
    const entry = await this.prisma.meetingParticipant.findFirst({
      where: {
        id: guest.participantId,
        meetingId,
        organizationId: guest.organizationId,
        // The same conditions the credential was resolved with, so a revoked link stops a socket too.
        userId: null,
        inviteTokenHash: { not: null },
        inviteTokenRevokedAt: null,
        // The invitee row and its meeting must be in the same organization.
        meeting: { organizationId: guest.organizationId },
      },
      select: { id: true, admissionStatus: true, meeting: { select: { status: true } } },
    });
    if (!entry) {
      return null;
    }
    const refused = entry.admissionStatus === 'waiting' || entry.admissionStatus === 'denied';
    return {
      meetingId,
      status: entry.meeting.status,
      isHost: false,
      admitted: !refused,
      participantId: entry.id,
      admission: entry.admissionStatus,
    };
  }
}
