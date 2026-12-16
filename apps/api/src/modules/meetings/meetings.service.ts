import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Meeting, type MeetingParticipant } from '@prisma/client';

import type { AppEnv } from '../../config';
import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { LivekitRoomService, RoomControlUnavailableError } from '../livekit';
import { UsersService } from '../users';
import { decodeCursor, encodeCursor } from './cursor';
import type { CreateMeetingDto } from './dto/create-meeting.dto';
import {
  DEFAULT_PAGE_SIZE,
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
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: LivekitRoomService,
    private readonly users: UsersService,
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

    const rows = await this.findPage(user, query.when, limit + 1, cursor);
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
    const ascending = when === 'upcoming';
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
        ${cursorFilter}
      ORDER BY ${startTime} ${direction}, m.id ${direction}
      LIMIT ${take}`);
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
  const lastJoin = p.lastJoinedAt ?? p.joinedAt;
  const inRoom = !p.leftAt || lastJoin > p.leftAt;
  if (!inRoom) {
    return p.leftAt;
  }
  return meeting.status === 'ended' ? meeting.endedAt : null;
}
