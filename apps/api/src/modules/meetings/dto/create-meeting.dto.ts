import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const MAX_INVITEES = 50;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateMeetingDto {
  @ApiProperty({ minLength: 1, maxLength: 200, example: 'Follow-up consultation' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'When to start, with a UTC offset. Leave out for an instant meeting.',
    example: '2027-03-01T09:30:00+05:30',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, {
    message: 'scheduledAt must include a UTC offset, e.g. Z or +05:30',
  })
  scheduledAt?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: MAX_INVITEES,
    description:
      'Invitee email addresses. Duplicates are ignored. Invitation emails are not sent yet.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_INVITEES)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v))
      : value,
  )
  @IsEmail({}, { each: true })
  @MaxLength(254, { each: true })
  invitees?: string[];

  @ApiPropertyOptional({
    default: false,
    description:
      'Invitees wait until the host admits them. Takes effect only where the waiting room is enabled for the deployment.',
  })
  @IsOptional()
  @IsBoolean()
  waitingRoomEnabled?: boolean;
}
