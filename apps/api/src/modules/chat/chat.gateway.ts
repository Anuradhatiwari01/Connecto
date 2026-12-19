import {
  HttpException,
  Inject,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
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
import {
  MEETING_EVENTS,
  MeetingAccessService,
  type MeetingAdmissionDecidedEvent,
  type MeetingWaitingLeftEvent,
  type MeetingWaitingStartedEvent,
  WaitingRoomService,
} from '../meetings';
import { GOAL_EVENTS, type GoalChangedEvent, type GoalDto } from '../goals';
import { ChatService } from './chat.service';
import type { MessageDto } from './dto/message.dto';
import { type Ack, ChatSendDto, JoinMeetingRoomDto } from './dto/realtime.dto';

interface SocketData {
  /** A member, or a guest of one meeting. Either may use chat. */
  actor: Actor;
  /** When the token that opened this connection stops being valid. */
  expiresAt: Date;
  expiryTimer?: NodeJS.Timeout;
  /** Invitee rows this connection is waiting as. When the last connection of one goes, they stop waiting. */
  waitingAs?: Set<string>;
}
interface ServerEvents {
  'chat.message': (message: MessageDto) => void;
  'auth.expired': () => void;
  /** To the host: someone started waiting. */
  'waiting.joined': (entry: WaitingJoinedPayload) => void;
  /** To the host: someone is no longer waiting, and why. */
  'waiting.left': (entry: WaitingLeftPayload) => void;
  /** To a waiter: the host let them in. They join as usual. */
  'waiting.admitted': (entry: { meetingId: string }) => void;
  /** To a waiter: the host refused them. */
  'waiting.denied': (entry: { meetingId: string }) => void;
  /** To the host and the participant of a goal: it was created or changed. */
  'goal.changed': (goal: GoalDto) => void;
}
export interface WaitingJoinedPayload {
  meetingId: string;
  participantId: string;
  name: string;
  guest: boolean;
  waitingSince: string;
}
export interface WaitingLeftPayload {
  meetingId: string;
  participantId: string;
  outcome: 'admitted' | 'denied' | 'left';
}
type ChatSocket = Socket<Record<string, never>, ServerEvents, Record<string, never>, SocketData>;

const MAX_TOKEN_LENGTH = 8192;
const MAX_ROOMS_PER_SOCKET = 5;
/** setTimeout cannot wait longer than this. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export const roomOf = (meetingId: string): string => `meeting:${meetingId}`;
/** Where the host hears about the waiting room. Only the host of the meeting can join it. */
export const hostRoomOf = (meetingId: string): string => `waiting-host:${meetingId}`;
/** Where one waiter hears the host's decision. Only that invitee can join it. */
export const waiterRoomOf = (participantId: string): string => `waiting-waiter:${participantId}`;
/** Every connection of one member. It is joined at the handshake and never by request, so only that member is in it. */
export const userRoomOf = (userId: string): string => `user:${userId}`;

/**
 * Real-time chat. A client connects with its bearer token, joins the rooms of meetings it
 * belongs to, and sends messages that are validated, rate limited and saved before anyone sees
 * them. Every message saved by any path (this gateway or the REST endpoint) is broadcast to
 * the meeting's room. Message text is never logged.
 */
@WebSocketGateway()
export class ChatGateway implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatGateway.name);

  /**
   * How long a waiter's connection may stay gone before they leave the list. A dropped network
   * that comes back within this time keeps the place in line. Public so tests can shorten it.
   */
  waitingGraceMs = 15_000;
  private readonly graceTimers = new Set<ReturnType<typeof setTimeout>>();

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly chat: ChatService,
    private readonly access: MeetingAccessService,
    private readonly waitingRoom: WaitingRoomService,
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

  onModuleDestroy(): void {
    for (const timer of this.graceTimers) clearTimeout(timer);
    this.graceTimers.clear();
  }

  handleConnection(socket: ChatSocket): void {
    // A guest has no account, so nothing addressed to a user reaches them.
    if (socket.data.actor.kind === 'member') {
      void socket.join(userRoomOf(socket.data.actor.principal.userId));
    }
  }

  handleDisconnect(socket: ChatSocket): void {
    clearTimeout(socket.data.expiryTimer);
    for (const participantId of socket.data.waitingAs ?? []) {
      const timer = setTimeout(() => {
        this.graceTimers.delete(timer);
        void this.stopWaitingIfAlone(participantId);
      }, this.waitingGraceMs);
      this.graceTimers.add(timer);
    }
  }

  /** The host starts listening for people at the door. Only the host of the meeting may. */
  @SubscribeMessage('waiting.watch')
  watchWaiting(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<{ meetingId: string }>> {
    return this.reply(socket, async () => {
      const { meetingId } = await parse(JoinMeetingRoomDto, body);
      const access = await this.access.findForActor(socket.data.actor, meetingId);
      // Anyone who is not the host gets the 404 of a meeting they cannot see: the list is not theirs to know about.
      if (!access || !access.isHost) {
        throw new NotFoundException('Meeting not found');
      }
      await socket.join(hostRoomOf(meetingId));
      return { meetingId };
    });
  }

  /**
   * A person the host has not admitted yet asks to hear the decision. It also marks them as
   * still there: when their last connection closes they leave the waiting list.
   */
  @SubscribeMessage('waiting.enter')
  enterWaiting(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<{ meetingId: string; status: 'waiting' | 'admitted' | 'denied' }>> {
    return this.reply(socket, async () => {
      const { meetingId } = await parse(JoinMeetingRoomDto, body);
      const access = await this.access.findForActor(socket.data.actor, meetingId);
      if (!access) {
        throw new NotFoundException('Meeting not found');
      }
      if (!access.participantId || !access.admission || access.isHost) {
        throw new ForbiddenException('You are not waiting for this meeting');
      }
      if (access.admission === 'waiting') {
        socket.data.waitingAs ??= new Set();
        socket.data.waitingAs.add(access.participantId);
        await socket.join(waiterRoomOf(access.participantId));
      }
      // A decision that came before this call is answered here, so nobody waits for an event they missed.
      return { meetingId, status: access.admission };
    });
  }

  /** The waiter gives up. */
  @SubscribeMessage('waiting.leave')
  leaveWaiting(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<{ meetingId: string }>> {
    return this.reply(socket, async () => {
      const { meetingId } = await parse(JoinMeetingRoomDto, body);
      const access = await this.access.findForActor(socket.data.actor, meetingId);
      if (access?.participantId && socket.data.waitingAs?.delete(access.participantId)) {
        await socket.leave(waiterRoomOf(access.participantId));
        await this.stopWaitingIfAlone(access.participantId);
      }
      return { meetingId };
    });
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

  @OnEvent(MEETING_EVENTS.waitingStarted)
  onWaitingStarted(event: MeetingWaitingStartedEvent): void {
    this.server?.to(hostRoomOf(event.meetingId)).emit('waiting.joined', {
      meetingId: event.meetingId,
      participantId: event.participantId,
      name: event.name,
      guest: event.guest,
      waitingSince: event.waitingSince,
    });
  }

  @OnEvent(MEETING_EVENTS.waitingLeft)
  onWaitingLeft(event: MeetingWaitingLeftEvent): void {
    this.server?.to(hostRoomOf(event.meetingId)).emit('waiting.left', {
      meetingId: event.meetingId,
      participantId: event.participantId,
      outcome: 'left',
    });
  }

  @OnEvent(MEETING_EVENTS.admissionDecided)
  onAdmissionDecided(event: MeetingAdmissionDecidedEvent): void {
    if (event.wasWaiting) {
      this.server?.to(hostRoomOf(event.meetingId)).emit('waiting.left', {
        meetingId: event.meetingId,
        participantId: event.participantId,
        outcome: event.decision === 'admitted' ? 'admitted' : 'denied',
      });
    }
    this.server
      ?.to(waiterRoomOf(event.participantId))
      .emit(event.decision === 'admitted' ? 'waiting.admitted' : 'waiting.denied', {
        meetingId: event.meetingId,
      });
  }

  @OnEvent(GOAL_EVENTS.changed)
  onGoalChanged({ goal }: GoalChangedEvent): void {
    this.server
      ?.to([userRoomOf(goal.createdById), userRoomOf(goal.participantUserId)])
      .emit('goal.changed', goal);
  }

  /** The invitee has no connection left that is waiting for them, so they are off the list. */
  private async stopWaitingIfAlone(participantId: string): Promise<void> {
    try {
      const remaining = (await this.server?.in(waiterRoomOf(participantId)).fetchSockets()) ?? [];
      if (remaining.length === 0) {
        await this.waitingRoom.leave(participantId);
      }
    } catch (error) {
      this.logger.error(`Could not update the waiting room: ${(error as Error).name}`);
    }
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
