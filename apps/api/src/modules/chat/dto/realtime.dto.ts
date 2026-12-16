import { IsUUID } from 'class-validator';

import { SendMessageDto } from './message.dto';

export class JoinMeetingRoomDto {
  @IsUUID()
  meetingId!: string;
}

/** `chat.send`: the same text rules as the REST endpoint, plus the meeting. */
export class ChatSendDto extends SendMessageDto {
  @IsUUID()
  meetingId!: string;
}

/** What every event answers with, so a client handles success and failure in one place. */
export type Ack<T> =
  { ok: true; data: T } | { ok: false; error: { status: number; message: string } };
