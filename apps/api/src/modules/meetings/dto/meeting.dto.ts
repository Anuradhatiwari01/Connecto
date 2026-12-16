import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const STATUSES = ['scheduled', 'live', 'ended', 'cancelled'] as const;

export class MeetingParticipantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ enum: ['host', 'participant'] })
  role!: 'host' | 'participant';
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

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class MeetingDto extends MeetingSummaryDto {
  @ApiProperty({
    type: [MeetingParticipantDto],
    description: 'The host sees everyone invited. An invitee sees only their own entry.',
  })
  participants!: MeetingParticipantDto[];
}

export class MeetingListDto {
  @ApiProperty({ type: [MeetingSummaryDto] })
  items!: MeetingSummaryDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` for the next page. Null on the last page.',
  })
  nextCursor!: string | null;
}
