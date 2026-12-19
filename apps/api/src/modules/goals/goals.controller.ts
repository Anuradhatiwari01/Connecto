import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentPrincipal, type Principal } from '../auth';
import { CreateGoalDto, GoalDto, GoalListDto, ListGoalsQuery, UpdateGoalDto } from './dto/goal.dto';
import { GoalsService } from './goals.service';

// No @AllowGuest(): a guest has no account, so no goals.
@ApiTags('goals')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token. Guests have no goals.' })
@Controller()
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Post('meetings/:meetingId/goals')
  @ApiOperation({
    summary: 'Set a goal for an invitee',
    description:
      'Host only. The goal belongs to the host and that person, and stays with them after this meeting. Both are told at once over the socket (goal.changed).',
  })
  @ApiCreatedResponse({ type: GoalDto })
  @ApiBadRequestResponse({ description: 'Invalid title, or the invitee is the host.' })
  @ApiForbiddenResponse({ description: 'The caller is not the host of the meeting.' })
  @ApiNotFoundResponse({ description: 'No such meeting or invitee, or the meeting is not yours.' })
  @ApiConflictResponse({ description: 'The invitee has no account yet.' })
  @ApiGoneResponse({ description: 'The meeting was cancelled.' })
  create(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() body: CreateGoalDto,
  ): Promise<GoalDto> {
    return this.goals.create(principal, meetingId, body);
  }

  @Get('goals')
  @ApiOperation({
    summary: 'Goals across sessions, newest first',
    description:
      'Without participantId: the goals set for you, from every host, each with the meeting it came from. With participantId (host): the goals you set for that person.',
  })
  @ApiOkResponse({ type: GoalListDto })
  @ApiNotFoundResponse({
    description: 'participantId is not an invitee with an account of one of your meetings.',
  })
  list(
    @CurrentPrincipal() principal: Principal,
    @Query() query: ListGoalsQuery,
  ): Promise<GoalListDto> {
    return this.goals.list(principal, query);
  }

  @Patch('goals/:goalId')
  @ApiOperation({
    summary: 'Change a goal',
    description:
      'The host who set it can change the title and the status. The participant can change only the status. The other person is told at once over the socket (goal.changed).',
  })
  @ApiOkResponse({ type: GoalDto })
  @ApiBadRequestResponse({ description: 'Nothing to change, or an invalid value.' })
  @ApiForbiddenResponse({ description: 'The participant tried to change the title.' })
  @ApiNotFoundResponse({ description: 'No such goal, or it is not yours.' })
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() body: UpdateGoalDto,
  ): Promise<GoalDto> {
    return this.goals.update(principal, goalId, body);
  }
}
