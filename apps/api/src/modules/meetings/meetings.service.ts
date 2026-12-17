import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, type Meeting, type MeetingParticipant } from '@prisma/client';

import type { AppEnv } from '../../config';
import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { LivekitRoomService, RoomControlUnavailableError } from '../livekit';
import { UsersService } from '../users';
import { decodeCursor, encodeCursor } from './cursor';
import type { CreateMeetingDto } from './dto/create-meeting.dto';
import type { UpdateMeetingDto } from './dto/update-meeting.dto';
import {
  MEETING_EVENTS,
  type MeetingCancelledEvent,
  type MeetingInviteesChangedEvent,
  type MeetingRescheduledEvent,
} from './events/meeting.events';
import {
  DEFAULT_PAGE_SIZE,
  MAX_RANGE_DAYS,
  type ListMeetingsQuery,
  type MeetingWhen,
} from './dto/list-meetings.query';
import type {
  MeetingDto,
  MeetingListDto,
  MeetingParticipantDto,
  MeetingSummaryDto,
} from './dto/meeting.dto';
import { generateJoinCode } from './join-code';
import { type Viewer, viewerOf, visibleTo } from './viewer';
import { WaitingRoomService } from './waiting-room.service';

/** A meeting stays "upcoming" for this long after its start time, so one in progress is not "past". */
const UPCOMING_GRACE_MS = 4 * 60 * 60 * 1000;
const SCHEDULE_PAST_TOLERANCE_MS = 5 * 60 * 1000;
const SCHEDULE_MAX_AHEAD_MS = 2 * 365 * 24 * 60 * 60 * 1000;
const JOIN_CODE_ATTEMPTS = 3;

type MeetingWithParticipants = Meeting & { participants: MeetingParticipant[] };

/**
 * Owns the meetings and meeting_participants tables. Every query is scoped by the
 * caller's organization, and a meeting is visible only to its host and invitees.
 * Someone who may not see a meeting gets the same 404 as for one that does not exist.
 */
@Injectable()
export class MeetingsService {
  private readonly logger = new Logger(MeetingsService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: LivekitRoomService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
    private readonly waitingRoom: WaitingRoomService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.baseUrl = config.get('APP_BASE_URL', { infer: true }).replace(/\/+$/, '');
  }

  async create(principal: Principal, input: CreateMeetingDto): Promise<MeetingDto> {
    const host = viewerOf(principal);
    const scheduledAt = this.parseSchedule(input.scheduledAt);
    const invitees = [...new Set(input.invitees ?? [])].filter((email) => email !== host.email);

    for (let attempt = 1; ; attempt += 1) {
      try {
        const meeting = await this.prisma.meeting.create({
          data: {
            organizationId: host.organizationId,
            hostId: host.id,
            title: input.title,
            joinCode: generateJoinCode(),
            scheduledAt,
            waitingRoomEnabled: input.waitingRoomEnabled ?? false,
            participants: {
              create: [
                {
                  organizationId: host.organizationId,
                  userId: host.id,
                  inviteEmail: host.email,
                  role: 'host',
                },
                ...invitees.map((email) => ({
                  organizationId: host.organizationId,
                  inviteEmail: email,
                })),
              ],
            },
          },
          include: { participants: true },
        });
        return this.toDetail(meeting, host, await this.namesOf(host.organizationId, [meeting]));
      } catch (error) {
        // A join code collision is astronomically unlikely, but the unique index is the real guard.
        const collided =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target).includes('join_code');
        if (!collided || attempt >= JOIN_CODE_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  async list(principal: Principal, query: ListMeetingsQuery): Promise<MeetingListDto> {
    const user = viewerOf(principal);
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
    const range = this.parseRange(query.from, query.to);

    const rows = await this.findPage(user, query.when, range, limit + 1, cursor);
    const page = rows.slice(0, limit);
    const last = page.at(-1);

    const meetings = await this.prisma.meeting.findMany({
      where: { id: { in: page.map((row) => row.id) }, organizationId: user.organizationId },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
    const byId = new Map(meetings.map((meeting) => [meeting.id, meeting]));
    const names = await this.namesOf(user.organizationId, meetings);

    return {
      items: page.flatMap((row) => {
        const meeting = byId.get(row.id);
        return meeting ? [this.toDetail(meeting, user, names)] : [];
      }),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ startTime: last.start_time, id: last.id })
          : null,
    };
  }

  async get(principal: Principal, id: string): Promise<MeetingDto> {
    const user = viewerOf(principal);
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, organizationId: user.organizationId, ...visibleTo(user) },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }
    return this.toDetail(meeting, user, await this.namesOf(user.organizationId, [meeting]));
  }

  /**
   * Changes the title, time or invitees of a meeting that has not started. `invitees` is the full
   * list after the change. Nothing is announced when nothing actually changed, so repeating a
   * request is safe.
   */
  async update(principal: Principal, id: string, input: UpdateMeetingDto): Promise<MeetingDto> {
    if (
      input.title === undefined &&
      input.scheduledAt === undefined &&
      input.invitees === undefined &&
      input.waitingRoomEnabled === undefined
    ) {
      throw new BadRequestException(
        'Send at least one of title, scheduledAt, invitees or waitingRoomEnabled',
      );
    }
    const user = viewerOf(principal);
    const meeting = await this.findManageable(principal, user, id);
    this.assertEditable(meeting);

    const requestedAt = input.scheduledAt === undefined ? undefined : new Date(input.scheduledAt);
    const timeChanged =
      requestedAt !== undefined && requestedAt.getTime() !== meeting.scheduledAt?.getTime();
    const scheduledAt = timeChanged ? this.parseSchedule(input.scheduledAt) : null;
    const title = input.title !== undefined && input.title !== meeting.title ? input.title : null;
    const waitingRoom =
      input.waitingRoomEnabled !== undefined &&
      input.waitingRoomEnabled !== meeting.waitingRoomEnabled
        ? input.waitingRoomEnabled
        : null;

    const hostEmail = meeting.participants.find((p) => p.role === 'host')?.inviteEmail;
    const current = meeting.participants.filter((p) => p.role !== 'host' && p.inviteEmail);
    const currentEmails = new Set(current.map((p) => p.inviteEmail as string));
    const wanted =
      input.invitees === undefined
        ? undefined
        : new Set(input.invitees.filter((email) => email !== hostEmail));
    const added = wanted ? [...wanted].filter((email) => !currentEmails.has(email)) : [];
    const removed = wanted ? [...currentEmails].filter((email) => !wanted.has(email)) : [];

    if (
      !timeChanged &&
      title === null &&
      waitingRoom === null &&
      added.length === 0 &&
      removed.length === 0
    ) {
      return this.toDetail(meeting, user, await this.namesOf(user.organizationId, [meeting]));
    }

    await this.prisma.$transaction(async (tx) => {
      // The status condition is the guard: a webhook may have started the meeting since we read it.
      // Writing title (even unchanged) also takes the row lock and refreshes updated_at.
      const claimed = await tx.meeting.updateMany({
        where: { id: meeting.id, organizationId: meeting.organizationId, status: 'scheduled' },
        data: {
          title: title ?? meeting.title,
          ...(scheduledAt ? { scheduledAt } : {}),
          ...(waitingRoom === null ? {} : { waitingRoomEnabled: waitingRoom }),
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('The meeting can no longer be changed');
      }
      if (removed.length > 0) {
        const leaving = await tx.meetingParticipant.findMany({
          where: {
            meetingId: meeting.id,
            organizationId: meeting.organizationId,
            role: { not: 'host' },
            inviteEmail: { in: removed },
          },
        });
        if (leaving.some(isInRoom)) {
          throw new ConflictException('An invitee who is in the room cannot be removed');
        }
        await tx.meetingParticipant.deleteMany({
          where: { id: { in: leaving.map((p) => p.id) }, organizationId: meeting.organizationId },
        });
      }
      if (added.length > 0) {
        // The unique (meeting, email) index makes a concurrent or repeated add harmless.
        await tx.meetingParticipant.createMany({
          data: added.map((email) => ({
            organizationId: meeting.organizationId,
            meetingId: meeting.id,
            inviteEmail: email,
          })),
          skipDuplicates: true,
        });
      }
    });

    const base = {
      meetingId: meeting.id,
      organizationId: meeting.organizationId,
      hostId: meeting.hostId,
      changedById: user.id,
      occurredAt: new Date().toISOString(),
    };
    if (scheduledAt) {
      this.publish<MeetingRescheduledEvent>(MEETING_EVENTS.rescheduled, {
        ...base,
        previousScheduledAt: meeting.scheduledAt?.toISOString() ?? null,
        scheduledAt: scheduledAt.toISOString(),
      });
    }
    if (added.length > 0 || removed.length > 0) {
      this.publish<MeetingInviteesChangedEvent>(MEETING_EVENTS.inviteesChanged, {
        ...base,
        added,
        removed,
      });
    }

    if (waitingRoom === false) {
      // Nobody should stay stuck behind a door the host took away.
      await this.waitingRoom.admitEveryoneWaiting(meeting.id, meeting.organizationId);
    }

    const updated = await this.reload(meeting.id, meeting.organizationId);
    return this.toDetail(updated, user, await this.namesOf(user.organizationId, [updated]));
  }

  /**
   * Cancels a meeting that has not started. Cancelling a cancelled meeting is a no-op. A meeting
   * that is live or over cannot be cancelled: end it instead.
   */
  async cancel(principal: Principal, id: string): Promise<MeetingDto> {
    const user = viewerOf(principal);
    const meeting = await this.findManageable(principal, user, id);
    if (meeting.status !== 'cancelled') {
      this.assertEditable(meeting);
      const claimed = await this.prisma.meeting.updateMany({
        where: { id: meeting.id, organizationId: meeting.organizationId, status: 'scheduled' },
        data: { status: 'cancelled' },
      });
      const after = await this.reload(meeting.id, meeting.organizationId);
      if (claimed.count === 0) {
        // Lost a race: a repeat of this request is fine, a meeting that went live is not.
        this.assertEditable(after, 'cancelled');
      } else {
        this.publish<MeetingCancelledEvent>(MEETING_EVENTS.cancelled, {
          meetingId: meeting.id,
          organizationId: meeting.organizationId,
          hostId: meeting.hostId,
          changedById: user.id,
          occurredAt: new Date().toISOString(),
          scheduledAt: meeting.scheduledAt?.toISOString() ?? null,
        });
      }
      return this.toDetail(after, user, await this.namesOf(user.organizationId, [after]));
    }
    return this.toDetail(meeting, user, await this.namesOf(user.organizationId, [meeting]));
  }

  /**
   * Ends the meeting for everyone: closes the room first, then records it. If the media server
   * cannot be reached nothing is recorded, so the host can simply try again.
   */
  async end(principal: Principal, id: string): Promise<MeetingDto> {
    const user = viewerOf(principal);
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, organizationId: user.organizationId },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
    // Anyone who is not the host or an organization admin gets the same answer as for no meeting.
    if (!meeting || (meeting.hostId !== user.id && principal.role !== 'org_admin')) {
      throw new NotFoundException('Meeting not found');
    }
    if (meeting.status === 'cancelled') {
      throw new ConflictException('A cancelled meeting cannot be ended');
    }
    if (meeting.status === 'ended') {
      return this.toDetail(meeting, user, await this.namesOf(user.organizationId, [meeting]));
    }

    try {
      await this.rooms.closeRoom(meeting.id);
    } catch (error) {
      if (error instanceof RoomControlUnavailableError) {
        throw new ServiceUnavailableException('Could not end the meeting right now. Try again.');
      }
      throw error;
    }

    const now = new Date();
    // Only a meeting that is still open: a parallel request or the room_finished webhook may have won.
    await this.prisma.$executeRaw`
      UPDATE meetings
      SET status = 'ended', ended_at = ${now}::timestamptz(3),
          started_at = COALESCE(started_at, ${now}::timestamptz(3)), updated_at = now()
      WHERE id = ${meeting.id}::uuid AND organization_id = ${meeting.organizationId}::uuid
        AND status IN ('scheduled', 'live')`;
    const ended = await this.prisma.meeting.findFirstOrThrow({
      where: { id: meeting.id, organizationId: meeting.organizationId },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
    return this.toDetail(ended, user, await this.namesOf(user.organizationId, [ended]));
  }

  /**
   * Keyset pagination over (start time, id), where start time is the scheduled time or,
   * for an instant meeting, the creation time. The id breaks ties so no meeting is
   * skipped or repeated. Raw SQL because Prisma cannot order by COALESCE.
   */
  private findPage(
    user: Viewer,
    when: MeetingWhen | undefined,
    range: { from?: Date; to?: Date },
    take: number,
    cursor: { startTime: Date; id: string } | undefined,
  ): Promise<{ id: string; start_time: Date }[]> {
    const startTime = Prisma.sql`COALESCE(m.scheduled_at, m.created_at)`;
    const upcomingSince = new Date(Date.now() - UPCOMING_GRACE_MS);
    const isUpcoming = Prisma.sql`(m.status IN ('scheduled', 'live') AND ${startTime} >= ${upcomingSince})`;

    const whenFilter =
      when === 'upcoming'
        ? Prisma.sql`AND ${isUpcoming}`
        : when === 'past'
          ? Prisma.sql`AND NOT ${isUpcoming}`
          : Prisma.empty;
    const rangeFilter = Prisma.sql`${range.from ? Prisma.sql`AND ${startTime} >= ${range.from}` : Prisma.empty} ${range.to ? Prisma.sql`AND ${startTime} < ${range.to}` : Prisma.empty}`;
    // A calendar range reads in time order, like upcoming. Without a range, past stays latest first.
    const ascending = when === 'upcoming' || range.from !== undefined || range.to !== undefined;
    const cursorFilter = cursor
      ? ascending
        ? Prisma.sql`AND (${startTime}, m.id) > (${cursor.startTime}, ${cursor.id}::uuid)`
        : Prisma.sql`AND (${startTime}, m.id) < (${cursor.startTime}, ${cursor.id}::uuid)`
      : Prisma.empty;
    const direction = ascending ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    return this.prisma.$queryRaw<{ id: string; start_time: Date }[]>(Prisma.sql`
      SELECT m.id, ${startTime} AS start_time
      FROM meetings m
      WHERE m.organization_id = ${user.organizationId}::uuid
        AND (
          m.host_id = ${user.id}::uuid
          OR EXISTS (
            SELECT 1 FROM meeting_participants p
            WHERE p.meeting_id = m.id
              AND p.organization_id = m.organization_id
              AND (p.user_id = ${user.id}::uuid OR p.invite_email = ${user.email})
          )
        )
        ${whenFilter}
        ${rangeFilter}
        ${cursorFilter}
      ORDER BY ${startTime} ${direction}, m.id ${direction}
      LIMIT ${take}`);
  }

  /**
   * The meeting, if the caller may change it: its host or an organization admin. Someone who
   * cannot see the meeting gets the same 404 as for one that does not exist; an invitee who can
   * see it gets a 403.
   */
  async findManageable(
    principal: Principal,
    user: Viewer,
    id: string,
  ): Promise<MeetingWithParticipants> {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, organizationId: user.organizationId },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }
    if (meeting.hostId === user.id || principal.role === 'org_admin') {
      return meeting;
    }
    const invited = meeting.participants.some(
      (p) => p.userId === user.id || p.inviteEmail === user.email,
    );
    if (!invited) {
      throw new NotFoundException('Meeting not found');
    }
    throw new ForbiddenException('Only the host can change this meeting');
  }

  /** Only a meeting that has not started can change. `allow` names a state that is fine as is. */
  private assertEditable(meeting: Meeting, allow?: Meeting['status']): void {
    if (meeting.status === 'scheduled' || meeting.status === allow) {
      return;
    }
    throw new ConflictException(
      meeting.status === 'cancelled'
        ? 'The meeting was cancelled'
        : meeting.status === 'live'
          ? 'The meeting is in progress'
          : 'The meeting has ended',
    );
  }

  private reload(id: string, organizationId: string): Promise<MeetingWithParticipants> {
    return this.prisma.meeting.findFirstOrThrow({
      where: { id, organizationId },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
  }

  /** The change is already saved, so a failing listener is logged and never fails the request. */
  private publish<T extends object>(name: string, payload: T): void {
    try {
      this.events.emit(name, payload);
    } catch (error) {
      this.logger.error(`A listener for ${name} failed: ${(error as Error).name}`);
    }
  }

  private parseRange(from: string | undefined, to: string | undefined): { from?: Date; to?: Date } {
    const start = from === undefined ? undefined : new Date(from);
    const end = to === undefined ? undefined : new Date(to);
    if (start && end) {
      if (end <= start) {
        throw new BadRequestException('to must be after from');
      }
      if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) {
        throw new BadRequestException(`from and to can be at most ${MAX_RANGE_DAYS} days apart`);
      }
    }
    return { from: start, to: end };
  }

  private parseSchedule(value: string | undefined): Date | null {
    if (value === undefined) {
      return null;
    }
    const at = new Date(value);
    const now = Date.now();
    if (Number.isNaN(at.getTime())) {
      throw new BadRequestException('scheduledAt is not a valid date');
    }
    if (at.getTime() < now - SCHEDULE_PAST_TOLERANCE_MS) {
      throw new BadRequestException('scheduledAt cannot be in the past');
    }
    if (at.getTime() > now + SCHEDULE_MAX_AHEAD_MS) {
      throw new BadRequestException('scheduledAt is more than two years ahead');
    }
    return at;
  }

  /** Display names of everyone with an account who took part in these meetings. */
  private namesOf(
    organizationId: string,
    meetings: MeetingWithParticipants[],
  ): Promise<Map<string, string>> {
    const ids = new Set<string>();
    for (const meeting of meetings) {
      for (const p of meeting.participants) {
        if (p.userId) ids.add(p.userId);
      }
    }
    return this.users.findNames(organizationId, [...ids]);
  }

  private toSummary(meeting: Meeting, viewer: Viewer): MeetingSummaryDto {
    const { startedAt, endedAt } = meeting;
    return {
      id: meeting.id,
      title: meeting.title,
      joinCode: meeting.joinCode,
      joinUrl: `${this.baseUrl}/join/${meeting.joinCode}`,
      scheduledAt: meeting.scheduledAt?.toISOString() ?? null,
      status: meeting.status,
      isHost: meeting.hostId === viewer.id,
      waitingRoomEnabled: meeting.waitingRoomEnabled,
      createdAt: meeting.createdAt.toISOString(),
      startedAt: startedAt?.toISOString() ?? null,
      endedAt: endedAt?.toISOString() ?? null,
      // Never negative: webhooks can arrive out of order.
      durationSeconds:
        startedAt && endedAt
          ? Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000))
          : null,
    };
  }

  private toDetail(
    meeting: MeetingWithParticipants,
    viewer: Viewer,
    names: Map<string, string>,
  ): MeetingDto {
    const isHost = meeting.hostId === viewer.id;
    // Invitees should not learn who else was invited to, or attended, a consultation.
    const visible = meeting.participants.filter(
      (p) => isHost || p.userId === viewer.id || p.inviteEmail === viewer.email,
    );
    return {
      ...this.toSummary(meeting, viewer),
      participants: visible.flatMap((p): MeetingParticipantDto[] =>
        p.inviteEmail
          ? [
              {
                id: p.id,
                email: p.inviteEmail,
                role: p.role,
                name: (p.userId && names.get(p.userId)) || null,
                joinedAt: p.joinedAt?.toISOString() ?? null,
                leftAt: leftAtOf(p, meeting)?.toISOString() ?? null,
              },
            ]
          : [],
      ),
    };
  }
}

/**
 * Whether someone is in the room is "joined more recently than left", because webhooks can
 * arrive in any order. Once the meeting has ended nobody is in the room, so someone who never
 * got a leave event left when the meeting ended.
 */
function leftAtOf(p: MeetingParticipant, meeting: Meeting): Date | null {
  if (!p.joinedAt) {
    return null;
  }
  if (!isInRoom(p)) {
    return p.leftAt;
  }
  return meeting.status === 'ended' ? meeting.endedAt : null;
}

function isInRoom(p: MeetingParticipant): boolean {
  if (!p.joinedAt) {
    return false;
  }
  const lastJoin = p.lastJoinedAt ?? p.joinedAt;
  return !p.leftAt || lastJoin > p.leftAt;
}
