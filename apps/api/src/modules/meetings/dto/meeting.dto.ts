import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const STATUSES = ['scheduled', 'live', 'ended', 'cancelled'] as const;

export class MeetingParticipantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ enum: ['host', 'participant'] })
  role!: 'host' | 'participant';

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null until the invitee has an account.',
  })
  name!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'First time they entered the room. Null if they never did.',
  })
  joinedAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When they last left. Null if they never joined or are in the room now. In an ended meeting, someone still in the room at the end left when the meeting ended.',
  })
  leftAt!: string | null;
}

export class MeetingSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ example: 'k3mq-x7dp-2wzn-hb4a' })
  joinCode!: string;

  @ApiProperty({ example: 'https://app.example.com/join/k3mq-x7dp-2wzn-hb4a' })
  joinUrl!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null for an instant meeting.',
  })
  scheduledAt!: string | null;

  @ApiProperty({ enum: STATUSES })
  status!: (typeof STATUSES)[number];

  @ApiProperty({ description: 'True when the caller is the host.' })
  isHost!: boolean;

  @ApiProperty({
    description:
      'Whether the host switched the waiting room on for this meeting. It applies only where the waiting room is enabled for the deployment.',
  })
  waitingRoomEnabled!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the room opened. Null if the meeting has not started.',
  })
  startedAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the meeting ended. Null until then.',
  })
  endedAt!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Seconds between start and end. Null until the meeting has both.',
  })
  durationSeconds!: number | null;
}

export class MeetingDto extends MeetingSummaryDto {
  @ApiProperty({
    type: [MeetingParticipantDto],
    description: 'The host sees everyone invited. An invitee sees only their own entry.',
  })
  participants!: MeetingParticipantDto[];
}

export class MeetingListDto {
  @ApiProperty({ type: [MeetingDto] })
  items!: MeetingDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` for the next page. Null on the last page.',
  })
  nextCursor!: string | null;
}
