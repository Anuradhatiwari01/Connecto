import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Meeting, type MeetingParticipant, type User } from '@prisma/client';

import type { AppEnv } from '../../config';
import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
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
    private readonly users: UsersService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.baseUrl = config.get('APP_BASE_URL', { infer: true }).replace(/\/+$/, '');
  }

  async create(principal: Principal, input: CreateMeetingDto): Promise<MeetingDto> {
    const host = await this.users.findOrProvision(principal);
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
        return this.toDetail(meeting, host);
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
    const user = await this.users.findOrProvision(principal);
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;

    const rows = await this.findPage(user, query.when, limit + 1, cursor);
    const page = rows.slice(0, limit);
    const last = page.at(-1);

    const meetings = await this.prisma.meeting.findMany({
      where: { id: { in: page.map((row) => row.id) }, organizationId: user.organizationId },
    });
    const byId = new Map(meetings.map((meeting) => [meeting.id, meeting]));

    return {
      items: page.flatMap((row) => {
        const meeting = byId.get(row.id);
        return meeting ? [this.toSummary(meeting, user)] : [];
      }),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ startTime: last.start_time, id: last.id })
          : null,
    };
  }

  async get(principal: Principal, id: string): Promise<MeetingDto> {
    const user = await this.users.findOrProvision(principal);
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, organizationId: user.organizationId, ...visibleTo(user) },
      include: { participants: { orderBy: { createdAt: 'asc' } } },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }
    return this.toDetail(meeting, user);
  }

  /**
   * Keyset pagination over (start time, id), where start time is the scheduled time or,
   * for an instant meeting, the creation time. The id breaks ties so no meeting is
   * skipped or repeated. Raw SQL because Prisma cannot order by COALESCE.
   */
  private findPage(
    user: User,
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

  private toSummary(meeting: Meeting, viewer: User): MeetingSummaryDto {
    return {
      id: meeting.id,
      title: meeting.title,
      joinCode: meeting.joinCode,
      joinUrl: `${this.baseUrl}/join/${meeting.joinCode}`,
      scheduledAt: meeting.scheduledAt?.toISOString() ?? null,
      status: meeting.status,
      isHost: meeting.hostId === viewer.id,
      createdAt: meeting.createdAt.toISOString(),
    };
  }

  private toDetail(meeting: MeetingWithParticipants, viewer: User): MeetingDto {
    const isHost = meeting.hostId === viewer.id;
    // Invitees should not learn who else was invited to a consultation.
    const visible = meeting.participants.filter(
      (p) => isHost || p.userId === viewer.id || p.inviteEmail === viewer.email,
    );
    return {
      ...this.toSummary(meeting, viewer),
      participants: visible.flatMap((p): MeetingParticipantDto[] =>
        p.inviteEmail ? [{ id: p.id, email: p.inviteEmail, role: p.role }] : [],
      ),
    };
  }
}

/** Prisma filter for "the host, or someone invited by user id or email". */
function visibleTo(user: User): Prisma.MeetingWhereInput {
  return {
    OR: [
      { hostId: user.id },
      {
        participants: {
          some: { OR: [{ userId: user.id }, { inviteEmail: user.email }] },
        },
      },
    ],
  };
}
