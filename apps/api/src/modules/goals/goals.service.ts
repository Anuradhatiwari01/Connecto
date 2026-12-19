import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Goal, Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { MeetingAccessService } from '../meetings';
import { UsersService } from '../users';
import { decodeCursor, encodeCursor } from './cursor';
import {
  type CreateGoalDto,
  DEFAULT_GOALS_PAGE_SIZE,
  type GoalDto,
  type GoalListDto,
  type ListGoalsQuery,
  type UpdateGoalDto,
} from './dto/goal.dto';
import { GOAL_EVENTS, type GoalChangedEvent } from './goal.events';

/**
 * Owns the goals table. A goal is set by a host for one participant and outlives its meeting: the
 * pair is its identity, the meeting only records where it was set. Only those two people can see
 * it. Goal titles are consultation data: stored and returned, never logged or put in an error.
 */
@Injectable()
export class GoalsService {
  private readonly logger = new Logger(GoalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MeetingAccessService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  /** The host of a meeting sets a goal for one of its invitees. */
  async create(principal: Principal, meetingId: string, input: CreateGoalDto): Promise<GoalDto> {
    const access = await this.access.find(principal, meetingId);
    if (!access) {
      throw new NotFoundException('Meeting not found');
    }
    if (!access.isHost) {
      throw new ForbiddenException('Only the host can set goals');
    }
    if (access.status === 'cancelled') {
      throw new GoneException('This meeting was cancelled');
    }

    const invitee = await this.access.findInvitee(principal, input.participantId);
    if (!invitee || invitee.meetingId !== access.meetingId) {
      throw new NotFoundException('Participant not found');
    }
    if (!invitee.userId) {
      throw new ConflictException('This person has no account yet, so they cannot have goals');
    }
    if (invitee.userId === principal.userId) {
      throw new BadRequestException('Goals are set for someone else');
    }

    const goal = await this.prisma.goal.create({
      data: {
        organizationId: principal.organizationId,
        meetingId: access.meetingId,
        createdById: principal.userId,
        participantUserId: invitee.userId,
        title: input.title,
      },
    });
    return this.announce(goal);
  }

  /**
   * The host edits the title and the status; the participant only the status. A goal of someone
   * else's answers 404, like one that does not exist.
   */
  async update(principal: Principal, goalId: string, changes: UpdateGoalDto): Promise<GoalDto> {
    if (changes.title === undefined && changes.status === undefined) {
      throw new BadRequestException('Send a title, a status or both');
    }
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, ...concerning(principal) },
    });
    if (!goal) {
      throw new NotFoundException('Goal not found');
    }
    if (changes.title !== undefined && goal.createdById !== principal.userId) {
      throw new ForbiddenException('Only the host can change the title of a goal');
    }

    const data: Prisma.GoalUpdateInput = {};
    if (changes.title !== undefined && changes.title !== goal.title) data.title = changes.title;
    if (changes.status !== undefined && changes.status !== goal.status)
      data.status = changes.status;
    // Saying what is already true changes nothing and tells nobody.
    if (Object.keys(data).length === 0) {
      return this.toDto(goal);
    }
    return this.announce(await this.prisma.goal.update({ where: { id: goal.id }, data }));
  }

  /**
   * Goals across all sessions, newest first. With `participantId` (a host): the ones the caller
   * set for that person. Without: the ones set for the caller.
   */
  async list(principal: Principal, query: ListGoalsQuery): Promise<GoalListDto> {
    const limit = query.limit ?? DEFAULT_GOALS_PAGE_SIZE;
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;

    const where: Prisma.GoalWhereInput = { organizationId: principal.organizationId };
    if (query.participantId) {
      const invitee = await this.access.findInvitee(principal, query.participantId);
      if (!invitee?.userId) {
        throw new NotFoundException('Participant not found');
      }
      where.createdById = principal.userId;
      where.participantUserId = invitee.userId;
    } else {
      where.participantUserId = principal.userId;
    }
    if (cursor) {
      where.OR = [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
      ];
    }

    const rows = await this.prisma.goal.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: await this.toDtos(page),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /** Builds the answer, then tells the two people it concerns. */
  private async announce(goal: Goal): Promise<GoalDto> {
    const dto = await this.toDto(goal);
    try {
      this.events.emit(GOAL_EVENTS.changed, { goal: dto } satisfies GoalChangedEvent);
    } catch (error) {
      // The goal is saved already, so a failing listener is logged and never fails the request.
      this.logger.error(`A listener for ${GOAL_EVENTS.changed} failed: ${(error as Error).name}`);
    }
    return dto;
  }

  private async toDto(goal: Goal): Promise<GoalDto> {
    return render(goal, await this.lookups([goal]));
  }

  private async toDtos(goals: Goal[]): Promise<GoalDto[]> {
    const lookups = await this.lookups(goals);
    return goals.map((goal) => render(goal, lookups));
  }

  /** The meeting titles and person names a page of goals shows, fetched once for the whole page. */
  private async lookups(goals: Goal[]): Promise<Lookups> {
    const organizationId = goals[0]?.organizationId;
    if (!organizationId) {
      return { meetings: new Map(), names: new Map() };
    }
    const [meetings, names] = await Promise.all([
      this.access.summarize(organizationId, [...new Set(goals.map((goal) => goal.meetingId))]),
      this.users.findNames(organizationId, [
        ...new Set(goals.flatMap((goal) => [goal.createdById, goal.participantUserId])),
      ]),
    ]);
    return { meetings, names };
  }
}

interface Lookups {
  meetings: Map<string, { title: string; at: Date }>;
  names: Map<string, string>;
}

function render(goal: Goal, { meetings, names }: Lookups): GoalDto {
  const meeting = meetings.get(goal.meetingId);
  return {
    id: goal.id,
    meeting: {
      id: goal.meetingId,
      title: meeting?.title ?? '',
      at: (meeting?.at ?? goal.createdAt).toISOString(),
    },
    createdById: goal.createdById,
    createdByName: names.get(goal.createdById) ?? '',
    participantUserId: goal.participantUserId,
    participantName: names.get(goal.participantUserId) ?? '',
    title: goal.title,
    status: goal.status,
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
  };
}

/** A goal is the caller's only if they set it or it is for them, in their organization. */
function concerning(principal: Principal): Prisma.GoalWhereInput {
  return {
    organizationId: principal.organizationId,
    OR: [{ createdById: principal.userId }, { participantUserId: principal.userId }],
  };
}
