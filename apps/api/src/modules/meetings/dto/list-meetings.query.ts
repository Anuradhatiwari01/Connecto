import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const MEETING_WHEN = ['upcoming', 'past'] as const;
export type MeetingWhen = (typeof MEETING_WHEN)[number];

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export class ListMeetingsQuery {
  @ApiPropertyOptional({
    enum: MEETING_WHEN,
    description:
      'upcoming: not ended or cancelled and starting within the last 4 hours or later, soonest first. past: everything else, latest first. Omit for all, latest first.',
  })
  @IsOptional()
  @IsIn(MEETING_WHEN)
  when?: MeetingWhen;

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
