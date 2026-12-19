import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const GOAL_STATUSES = ['not_started', 'in_progress', 'done'] as const;
export type GoalStatusValue = (typeof GOAL_STATUSES)[number];

export const MAX_GOAL_TITLE_LENGTH = 200;
export const DEFAULT_GOALS_PAGE_SIZE = 50;
export const MAX_GOALS_PAGE_SIZE = 100;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class GoalMeetingDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({
    format: 'date-time',
    description: 'When the meeting was scheduled, or created for an instant meeting.',
  })
  at!: string;
}

export class GoalDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: GoalMeetingDto, description: 'The meeting the goal was set in.' })
  meeting!: GoalMeetingDto;
  @ApiProperty({ format: 'uuid', description: 'The host who set the goal.' })
  createdById!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ format: 'uuid', description: 'The person the goal is for.' })
  participantUserId!: string;
  @ApiProperty() participantName!: string;
  @ApiProperty({ maxLength: MAX_GOAL_TITLE_LENGTH }) title!: string;
  @ApiProperty({ enum: GOAL_STATUSES }) status!: GoalStatusValue;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

export class GoalListDto {
  @ApiProperty({ type: [GoalDto] }) items!: GoalDto[];
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Pass as cursor for the next page. Null on the last page.',
  })
  nextCursor!: string | null;
}

export class CreateGoalDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The invitee row (the id in the meeting’s participants list) of the person the goal is for. They need an account.',
  })
  @IsUUID()
  participantId!: string;

  @ApiProperty({ minLength: 1, maxLength: MAX_GOAL_TITLE_LENGTH, example: 'Walk 20 minutes a day' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_GOAL_TITLE_LENGTH)
  // The database cannot store NUL characters.
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\u0000]*$/, { message: 'title must not contain NUL characters' })
  title!: string;
}

export class UpdateGoalDto {
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: MAX_GOAL_TITLE_LENGTH,
    description: 'Only the host who set the goal can change the title.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_GOAL_TITLE_LENGTH)
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\u0000]*$/, { message: 'title must not contain NUL characters' })
  title?: string;

  @ApiPropertyOptional({
    enum: GOAL_STATUSES,
    description: 'The host and the participant can both change the status.',
  })
  @IsOptional()
  @IsIn(GOAL_STATUSES)
  status?: GoalStatusValue;
}

export class ListGoalsQuery {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Host only: an invitee row of any of your meetings. Lists the goals you set for that person across all your sessions. Leave out to list the goals set for you.',
  })
  @IsOptional()
  @IsUUID()
  participantId?: string;

  @ApiPropertyOptional({ description: 'The nextCursor of the previous page.' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_GOALS_PAGE_SIZE,
    default: DEFAULT_GOALS_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_GOALS_PAGE_SIZE)
  limit?: number;
}
