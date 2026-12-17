import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const MEETING_WHEN = ['upcoming', 'past'] as const;
export type MeetingWhen = (typeof MEETING_WHEN)[number];

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
/** Long enough for a month view with the days of the neighbouring months around it. */
export const MAX_RANGE_DAYS = 93;

const OFFSET = /(Z|[+-]\d{2}:\d{2})$/;
const OFFSET_MESSAGE = 'must include a UTC offset, e.g. Z or +05:30';

export class ListMeetingsQuery {
  @ApiPropertyOptional({
    enum: MEETING_WHEN,
    description:
      'upcoming: not ended or cancelled and starting within the last 4 hours or later, soonest first. past: everything else, latest first. Omit for all, latest first.',
  })
  @IsOptional()
  @IsIn(MEETING_WHEN)
  when?: MeetingWhen;

  @ApiPropertyOptional({
    format: 'date-time',
    description: `Only meetings starting at or after this time (the scheduled time, or the creation time for an instant meeting). With from or to and no when, the list is soonest first, so a calendar range reads in order. Can be combined with when. At most ${MAX_RANGE_DAYS} days between from and to.`,
    example: '2027-03-01T00:00:00+05:30',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(OFFSET, { message: `from ${OFFSET_MESSAGE}` })
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Only meetings starting before this time. See from.',
    example: '2027-04-01T00:00:00+05:30',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(OFFSET, { message: `to ${OFFSET_MESSAGE}` })
  to?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  @ApiPropertyOptional({ description: 'The nextCursor of the previous page.' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;
}
