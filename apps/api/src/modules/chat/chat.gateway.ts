import {
  HttpException,
  Inject,
  Logger,
  type OnModuleInit,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Server, Socket } from 'socket.io';

import {
  type Actor,
  GUEST_RESOLVER,
  GuestCredentialService,
  type GuestResolver,
  type Identity,
  InvalidTokenError,
  isGuestToken,
  JwtVerifierService,
  PRINCIPAL_RESOLVER,
  type PrincipalResolver,
  VerifierUnavailableError,
} from '../auth';
import { MeetingAccessService } from '../meetings';
import { ChatService } from './chat.service';
import type { MessageDto } from './dto/message.dto';
import { type Ack, ChatSendDto, JoinMeetingRoomDto } from './dto/realtime.dto';

interface SocketData {
  /** A member, or a guest of one meeting. Either may use chat. */
  actor: Actor;
  /** When the token that opened this connection stops being valid. */
  expiresAt: Date;
  expiryTimer?: NodeJS.Timeout;
}
interface ServerEvents {
  'chat.message': (message: MessageDto) => void;
  'auth.expired': () => void;
}
type ChatSocket = Socket<Record<string, never>, ServerEvents, Record<string, never>, SocketData>;

const MAX_TOKEN_LENGTH = 8192;
const MAX_ROOMS_PER_SOCKET = 5;
/** setTimeout cannot wait longer than this. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export const roomOf = (meetingId: string): string => `meeting:${meetingId}`;

/**
 * Real-time chat. A client connects with its bearer token, joins the rooms of meetings it
 * belongs to, and sends messages that are validated, rate limited and saved before anyone sees
 * them. Every message saved by any path (this gateway or the REST endpoint) is broadcast to
 * the meeting's room. Message text is never logged.
 */
@WebSocketGateway()
export class ChatGateway implements OnModuleInit {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly chat: ChatService,
    private readonly access: MeetingAccessService,
    private readonly verifier: JwtVerifierService,
    @Inject(PRINCIPAL_RESOLVER) private readonly resolver: PrincipalResolver,
    private readonly guestCredentials: GuestCredentialService,
    @Inject(GUEST_RESOLVER) private readonly guestResolver: GuestResolver,
  ) {}

  onModuleInit(): void {
    this.chat.onMessageSaved((message) => this.broadcast(message));
  }

  /** Called by Nest once the Socket.IO server exists. Authenticates every connection at the handshake. */
  afterInit(server: Server): void {
    server.use((socket, next) => {
      this.authenticate(socket as ChatSocket).then(
        () => next(),
        (error: unknown) => next(error instanceof Error ? error : new Error('unauthorized')),
      );
    });
  }

  handleDisconnect(socket: ChatSocket): void {
    clearTimeout(socket.data.expiryTimer);
  }

  @SubscribeMessage('meeting.join')
  join(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<{ meetingId: string }>> {
    return this.reply(socket, async () => {
      const { meetingId } = await parse(JoinMeetingRoomDto, body);
      const room = roomOf(meetingId);
      const joined = [...socket.rooms].filter((r) => r.startsWith('meeting:'));
      if (!joined.includes(room) && joined.length >= MAX_ROOMS_PER_SOCKET) {
        throw new ForbiddenException('Too many meetings open on one connection');
      }
      await this.requireAccess(socket.data.actor, meetingId);
      await socket.join(room);
      return { meetingId };
    });
  }

  @SubscribeMessage('meeting.leave')
  leave(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<{ meetingId: string }>> {
    return this.reply(socket, async () => {
      const { meetingId } = await parse(JoinMeetingRoomDto, body);
      await socket.leave(roomOf(meetingId));
      return { meetingId };
    });
  }

  @SubscribeMessage('chat.send')
  send(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<MessageDto>> {
    return this.reply(socket, async () => {
      const { meetingId, text } = await parse(ChatSendDto, body);
      if (!socket.rooms.has(roomOf(meetingId))) {
        throw new ForbiddenException('Join the meeting before sending messages');
      }
      // The service checks access again, so a revoked invitation stops working at once.
      return this.chat.send(socket.data.actor, meetingId, text);
    });
  }

  private broadcast(message: MessageDto): void {
    // The server is missing only when the gateway never started, which is not a reason to fail a send.
    this.server?.to(roomOf(message.meetingId)).emit('chat.message', message);
  }

  private async authenticate(socket: ChatSocket): Promise<void> {
    const token = tokenFrom(socket);
    if (!token) {
      throw new Error('unauthorized');
    }
    if (isGuestToken(token)) {
      await this.authenticateGuest(socket, token);
      return;
    }
    let identity: Identity;
    try {
      identity = await this.verifier.verify(token);
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        this.logger.debug(`Socket refused: ${error.reason}`);
        throw new Error('unauthorized');
      }
      if (error instanceof VerifierUnavailableError) {
        throw new Error('unavailable');
      }
      throw error;
    }
    const principal = await this.resolver.resolve(identity);
    if (!principal) {
      throw new Error('forbidden');
    }

    this.accept(socket, { kind: 'member', principal }, identity.expiresAt);
  }

  /** A guest credential, checked against the database like a member's token is. */
  private async authenticateGuest(socket: ChatSocket, token: string): Promise<void> {
    try {
      const claims = await this.guestCredentials.verify(token);
      const guest = await this.guestResolver.resolve(claims);
      if (!guest) {
        throw new InvalidTokenError('no such guest');
      }
      this.accept(socket, { kind: 'guest', guest }, claims.expiresAt);
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        this.logger.debug(`Socket refused: ${error.reason}`);
        throw new Error('unauthorized');
      }
      throw error;
    }
  }

  private accept(socket: ChatSocket, actor: Actor, expiresAt: Date): void {
    socket.data = { actor, expiresAt };
    // A connection must not outlive its token. The client reconnects with a fresh one.
    const remaining = Math.min(expiresAt.getTime() - Date.now(), MAX_TIMER_MS);
    socket.data.expiryTimer = setTimeout(() => this.expire(socket), Math.max(remaining, 0));
    socket.data.expiryTimer.unref();
  }

  private expire(socket: ChatSocket): void {
    socket.emit('auth.expired');
    socket.disconnect(true);
  }

  private async requireAccess(actor: Actor, meetingId: string): Promise<void> {
    const access = await this.access.findForActor(actor, meetingId);
    if (!access) {
      throw new NotFoundException('Meeting not found');
    }
    if (!access.admitted) {
      throw new ForbiddenException('You have not been admitted to this meeting');
    }
  }

  /** Runs a handler and turns the result or the failure into an acknowledgement. Never throws. */
  private async reply<T>(socket: ChatSocket, work: () => Promise<T>): Promise<Ack<T>> {
    if (socket.data.expiresAt.getTime() <= Date.now()) {
      this.expire(socket);
      return { ok: false, error: { status: 401, message: 'Your session has expired' } };
    }
    try {
      return { ok: true, data: await work() };
    } catch (error) {
      if (error instanceof HttpException) {
        return { ok: false, error: { status: error.getStatus(), message: messageOf(error) } };
      }
      // Log what failed, never what was said.
      this.logger.error(`Chat event failed: ${error instanceof Error ? error.name : 'unknown'}`);
      return { ok: false, error: { status: 500, message: 'Something went wrong' } };
    }
  }
}

function tokenFrom(socket: ChatSocket): string | undefined {
  const fromAuth: unknown = socket.handshake.auth?.token;
  const header = socket.handshake.headers.authorization;
  const token =
    typeof fromAuth === 'string'
      ? fromAuth
      : typeof header === 'string'
        ? /^Bearer\s+(\S+)$/i.exec(header)?.[1]
        : undefined;
  return token && token.length <= MAX_TOKEN_LENGTH ? token : undefined;
}

/** Same rules as the REST validation pipe: strip nothing silently, reject unknown fields. */
async function parse<T extends object>(type: new () => T, body: unknown): Promise<T> {
  // Anything but a plain object (a missing body, text, an array) is malformed before field checks.
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpException('Invalid request', 400);
  }
  const instance = plainToInstance(type, body);
  const problems = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (problems.length > 0) {
    throw new HttpException('Invalid request', 400);
  }
  return instance;
}

function messageOf(error: HttpException): string {
  const response = error.getResponse();
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  return typeof message === 'string' ? message : error.message;
}
