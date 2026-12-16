import {
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Message } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { MeetingAccessService, type MeetingAccess } from '../meetings';
import { UsersService } from '../users';
import { ChatRateLimiter } from './chat-rate-limiter';
import { decodeCursor, encodeCursor } from './cursor';
import {
  DEFAULT_MESSAGES_PAGE_SIZE,
  type ListMessagesQuery,
  type MessageDto,
  type MessageListDto,
} from './dto/message.dto';

/**
 * Owns the messages table. Message text is consultation data: it is stored and returned, and
 * never written to a log or an error message.
 */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly subscribers = new Set<(message: MessageDto) => void>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MeetingAccessService,
    private readonly users: UsersService,
    private readonly limiter: ChatRateLimiter,
  ) {}

  /** Called with every saved message, however it was sent. Used to fan messages out live. */
  onMessageSaved(subscriber: (message: MessageDto) => void): void {
    this.subscribers.add(subscriber);
  }

  /** Saves a message. The text must already be validated and trimmed. */
  async send(principal: Principal, meetingId: string, text: string): Promise<MessageDto> {
    const access = await this.requireAccess(principal, meetingId);
    if (access.status === 'ended') {
      throw new GoneException('This meeting has ended. Its chat is read only.');
    }
    if (access.status === 'cancelled') {
      throw new GoneException('This meeting was cancelled');
    }
    await this.limiter.consume(principal.userId);

    const message = await this.prisma.message.create({
      data: {
        organizationId: principal.organizationId,
        meetingId: access.meetingId,
        senderId: principal.userId,
        body: text,
      },
    });
    const dto = toDto(message, new Map([[principal.userId, principal.name]]));
    this.notify(dto);
    return dto;
  }

  /** The message is already saved, so a failing subscriber must not fail the send. */
  private notify(message: MessageDto): void {
    for (const subscriber of this.subscribers) {
      try {
        subscriber(message);
      } catch (error) {
        this.logger.error(
          `A chat subscriber failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }
  }

  /** The history, oldest first. Keyset pagination over (created at, id) so nothing is skipped or repeated. */
  async list(
    principal: Principal,
    meetingId: string,
    query: ListMessagesQuery,
  ): Promise<MessageListDto> {
    const access = await this.requireAccess(principal, meetingId);
    const limit = query.limit ?? DEFAULT_MESSAGES_PAGE_SIZE;
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;

    const rows = await this.prisma.message.findMany({
      where: {
        organizationId: principal.organizationId,
        meetingId: access.meetingId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { gt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { gt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const names = await this.users.findNames(principal.organizationId, [
      ...new Set(page.map((message) => message.senderId)),
    ]);

    return {
      items: page.map((message) => toDto(message, names)),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /** Same answer for "no such meeting" and "not yours", so meeting ids cannot be probed. */
  private async requireAccess(principal: Principal, meetingId: string): Promise<MeetingAccess> {
    const access = await this.access.find(principal, meetingId);
    if (!access) {
      throw new NotFoundException('Meeting not found');
    }
    if (!access.admitted) {
      throw new ForbiddenException('You have not been admitted to this meeting');
    }
    return access;
  }
}

function toDto(message: Message, names: Map<string, string>): MessageDto {
  return {
    id: message.id,
    meetingId: message.meetingId,
    sender: { id: message.senderId, name: names.get(message.senderId) ?? 'Former member' },
    text: message.body,
    createdAt: message.createdAt.toISOString(),
  };
}
