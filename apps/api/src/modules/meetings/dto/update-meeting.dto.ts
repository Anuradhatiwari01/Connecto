import { ApiPropertyOptional } from '@nestjs/swagger';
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

import { MAX_INVITEES } from './create-meeting.dto';

/** Every field is optional, but at least one must be sent. */
export class UpdateMeetingDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 200 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'The new start time, with a UTC offset.',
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
      'The complete list of invitee emails after the change, not only what is new. Anyone missing from it is removed, unless they are in the room right now. Duplicates and the host are ignored.',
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
    description:
      'Switch the waiting room on or off. Turning it off admits whoever is waiting. Only while the meeting has not started.',
  })
  @IsOptional()
  @IsBoolean()
  waitingRoomEnabled?: boolean;
}
