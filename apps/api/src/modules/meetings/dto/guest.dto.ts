import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

import { INVITE_TOKEN_PATTERN } from '../invite-token';
import { JoinMeetingResponseDto } from './join-meeting.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class GuestInviteRequestDto {
  @ApiProperty({
    format: 'email',
    description: 'An invitee of the meeting who has no account, as it was invited.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class GuestInviteDto {
  @ApiProperty({
    description:
      'The invite token for the guest link. Shown once and never stored, only its hash is. Issuing again replaces it.',
  })
  token!: string;

  @ApiProperty({ format: 'date-time', description: 'After this the link stops working.' })
  expiresAt!: string;
}

export class GuestJoinDto {
  @ApiProperty({
    description: 'The invite token from the guest link.',
    minLength: 43,
    maxLength: 43,
  })
  @IsString()
  @Matches(INVITE_TOKEN_PATTERN, { message: 'token is not valid' })
  token!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 60,
    example: 'Priya',
    description: 'The name shown to the other people in the room and in chat.',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  // No control or formatting characters: they can hide or reorder text in someone else's screen.
  @Matches(/^[^\p{Cc}\p{Cf}]+$/u, { message: 'name must not contain control characters' })
  name!: string;

  @ApiPropertyOptional({
    description: 'Needed only when the meeting has a passcode and passcodes are enabled.',
    minLength: 1,
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  passcode?: string;
}

export class GuestJoinResponseDto extends JoinMeetingResponseDto {
  @ApiProperty({ enum: ['admitted'] })
  status!: 'admitted';

  @ApiProperty({
    description:
      'The guest session credential. Send it as a bearer token to the chat of this meeting, which is all it opens. Not the invite token.',
  })
  guestToken!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'When the credential stops working. Join again for a new one.',
  })
  guestTokenExpiresAt!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'The guest’s identity in the media room, and in chat as guest:<id>.',
  })
  participantId!: string;
}

export class GuestWaitingDto {
  @ApiProperty({
    enum: ['waiting'],
    description:
      'The host has not admitted the guest yet. There is no media token. Listen on the chat socket (waiting.enter) and join again once admitted.',
  })
  status!: 'waiting';

  @ApiProperty({ format: 'uuid' })
  meetingId!: string;

  @ApiProperty({
    description:
      'The guest session credential. It opens the waiting-room socket event and, once admitted, the chat. Not the invite token.',
  })
  guestToken!: string;

  @ApiProperty({ format: 'date-time' })
  guestTokenExpiresAt!: string;

  @ApiProperty({ format: 'uuid' })
  participantId!: string;
}
