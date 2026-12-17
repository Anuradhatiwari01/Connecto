import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { AdmissionStatus, Meeting } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { UsersService } from '../users';
import type { WaitingEntryDto, WaitingListDto } from './dto/waiting-room.dto';
import {
  MEETING_EVENTS,
  type MeetingAdmissionDecidedEvent,
  type MeetingWaitingLeftEvent,
  type MeetingWaitingStartedEvent,
} from './events/meeting.events';
import { viewerOf } from './viewer';

/** A decision is a compare-and-set, so a concurrent change makes it read again. */
const DECISION_ATTEMPTS = 3;

/**
 * The host's side of the waiting room, and the state changes behind it (FR-5.1). Who is waiting
 * is the invitee's admission status, so every change is a conditional update: two hosts clicking
 * at once, or a waiter leaving as they are admitted, cannot produce a contradiction. Each change
 * that really happens is announced once as a domain event; the chat gateway turns those into
 * socket events. Repeating a decision announces nothing.
 */
@Injectable()
export class WaitingRoomService {
  private readonly logger = new Logger(WaitingRoomService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly users: UsersService,
  ) {}

  /** Who is waiting now, oldest first. Only the host may ask. */
  async list(principal: Principal, meetingId: string): Promise<WaitingListDto> {
    const meeting = await this.findHosted(principal, meetingId);
    const rows = await this.prisma.meetingParticipant.findMany({
      where: {
        meetingId: meeting.id,
        organizationId: meeting.organizationId,
        admissionStatus: 'waiting',
      },
      include: { user: { select: { name: true } } },
      orderBy: [{ waitingSince: 'asc' }, { id: 'asc' }],
    });
    const items = await Promise.all(
      rows.map(async (row): Promise<WaitingEntryDto> => {
        // A member who has not been let in yet is not linked to their invitee row (that happens on
        // the join that succeeds), so their account is found by the email they were invited by.
        const guest = row.userId === null && row.guestName !== null;
        const account =
          row.user ??
          (guest || !row.inviteEmail
            ? null
            : await this.users.findByEmailInOrganization(meeting.organizationId, row.inviteEmail));
        return {
          participantId: row.id,
          name: account?.name ?? row.guestName ?? 'Guest',
          guest,
          waitingSince: (row.waitingSince ?? row.updatedAt).toISOString(),
        };
      }),
    );
    return { items };
  }

  admit(principal: Principal, meetingId: string, participantId: string): Promise<void> {
    return this.decide(principal, meetingId, participantId, 'admitted');
  }

  deny(principal: Principal, meetingId: string, participantId: string): Promise<void> {
    return this.decide(principal, meetingId, participantId, 'denied');
  }

  /** Puts an invitee in the waiting room when they are not in it yet. The host is told once, however often they retry. */
  async enqueue(
    entry: { id: string; organizationId: string; meetingId: string },
    name: string,
    guest: boolean,
  ): Promise<void> {
    const waitingSince = new Date();
    const changed = await this.prisma.meetingParticipant.updateMany({
      where: { id: entry.id, organizationId: entry.organizationId, admissionStatus: null },
      data: { admissionStatus: 'waiting', waitingSince },
    });
    if (changed.count === 1) {
      this.publish<MeetingWaitingStartedEvent>(MEETING_EVENTS.waitingStarted, {
        meetingId: entry.meetingId,
        organizationId: entry.organizationId,
        participantId: entry.id,
        name,
        guest,
        waitingSince: waitingSince.toISOString(),
      });
    }
  }

  /** A waiter who goes away is no longer waiting, so the host's list does not fill with people who left. */
  async leave(participantId: string): Promise<void> {
    const entry = await this.prisma.meetingParticipant.findFirst({
      where: { id: participantId, admissionStatus: 'waiting' },
      select: { id: true, meetingId: true, organizationId: true },
    });
    if (!entry) {
      return;
    }
    const changed = await this.prisma.meetingParticipant.updateMany({
      where: { id: entry.id, organizationId: entry.organizationId, admissionStatus: 'waiting' },
      data: { admissionStatus: null },
    });
    if (changed.count === 1) {
      this.publish<MeetingWaitingLeftEvent>(MEETING_EVENTS.waitingLeft, {
        meetingId: entry.meetingId,
        organizationId: entry.organizationId,
        participantId: entry.id,
      });
    }
  }

  /** The host switched the waiting room off: whoever is waiting can come in. */
  async admitEveryoneWaiting(meetingId: string, organizationId: string): Promise<void> {
    const waiting = await this.prisma.meetingParticipant.findMany({
      where: { meetingId, organizationId, admissionStatus: 'waiting' },
      select: { id: true },
    });
    for (const { id } of waiting) {
      await this.decideEntry(meetingId, organizationId, id, 'admitted');
    }
  }

  private async decide(
    principal: Principal,
    meetingId: string,
    participantId: string,
    decision: 'admitted' | 'denied',
  ): Promise<void> {
    const meeting = await this.findHosted(principal, meetingId);
    if (meeting.status === 'cancelled' || meeting.status === 'ended') {
      throw new ConflictException(
        meeting.status === 'cancelled' ? 'The meeting was cancelled' : 'The meeting has ended',
      );
    }
    await this.decideEntry(meeting.id, meeting.organizationId, participantId, decision);
  }

  private async decideEntry(
    meetingId: string,
    organizationId: string,
    participantId: string,
    decision: 'admitted' | 'denied',
  ): Promise<void> {
    for (let attempt = 1; attempt <= DECISION_ATTEMPTS; attempt += 1) {
      const entry = await this.prisma.meetingParticipant.findFirst({
        // The host is never in the waiting room, so their row is not an invitee to decide about.
        where: {
          id: participantId,
          meetingId,
          organizationId,
          role: 'participant',
        },
        select: { id: true, admissionStatus: true },
      });
      if (!entry) {
        throw new NotFoundException('Invitee not found');
      }
      if (entry.admissionStatus === decision) {
        return;
      }
      if (decision === 'denied' && entry.admissionStatus === 'admitted') {
        throw new ConflictException('This person has already been admitted');
      }
      const changed = await this.prisma.meetingParticipant.updateMany({
        where: {
          id: entry.id,
          organizationId,
          admissionStatus: entry.admissionStatus as AdmissionStatus | null,
        },
        data: { admissionStatus: decision },
      });
      if (changed.count === 1) {
        this.publish<MeetingAdmissionDecidedEvent>(MEETING_EVENTS.admissionDecided, {
          meetingId,
          organizationId,
          participantId: entry.id,
          decision,
          wasWaiting: entry.admissionStatus === 'waiting',
        });
        return;
      }
    }
    throw new ConflictException('This invitee just changed. Try again.');
  }

  /** The meeting, if the caller hosts it. An invitee gets a 403, anyone else the 404 of a meeting that is not there. */
  private async findHosted(principal: Principal, meetingId: string): Promise<Meeting> {
    const user = viewerOf(principal);
    const meeting = await this.prisma.meeting.findFirst({
      where: { id: meetingId, organizationId: user.organizationId },
      include: {
        participants: {
          where: { OR: [{ userId: user.id }, { inviteEmail: user.email }] },
          select: { id: true },
        },
      },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }
    if (meeting.hostId === user.id) {
      return meeting;
    }
    if (meeting.participants.length === 0) {
      throw new NotFoundException('Meeting not found');
    }
    throw new ForbiddenException('Only the host can manage the waiting room');
  }

  /** The change is saved already, so a failing listener is logged and never fails the request. */
  private publish<T extends object>(name: string, payload: T): void {
    try {
      this.events.emit(name, payload);
    } catch (error) {
      this.logger.error(`A listener for ${name} failed: ${(error as Error).name}`);
    }
  }
}
