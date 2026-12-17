import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentPrincipal, Roles, type Principal } from '../auth';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { ListMeetingsQuery } from './dto/list-meetings.query';
import { JoinMeetingDto, JoinMeetingResponseDto, MemberWaitingDto } from './dto/join-meeting.dto';
import { MeetingDto, MeetingListDto } from './dto/meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import { MeetingJoinService } from './meeting-join.service';
import { MeetingsService } from './meetings.service';
import type { StatusReply } from './status-reply';

@ApiTags('meetings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@Controller('meetings')
export class MeetingsController {
  constructor(
    private readonly meetings: MeetingsService,
    private readonly joinService: MeetingJoinService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles('host', 'org_admin')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create an instant or scheduled consultation' })
  @ApiCreatedResponse({ type: MeetingDto })
  @ApiBadRequestResponse({ description: 'Invalid title, time or invitees.' })
  @ApiForbiddenResponse({ description: 'Only hosts and organization admins can create meetings.' })
  create(
    @CurrentPrincipal() principal: Principal,
    @Body() body: CreateMeetingDto,
  ): Promise<MeetingDto> {
    return this.meetings.create(principal, body);
  }

  @Get()
  @ApiOperation({ summary: 'Meetings you host or are invited to' })
  @ApiOkResponse({ type: MeetingListDto })
  @ApiBadRequestResponse({ description: 'Invalid filter, limit or cursor.' })
  list(
    @CurrentPrincipal() principal: Principal,
    @Query() query: ListMeetingsQuery,
  ): Promise<MeetingListDto> {
    return this.meetings.list(principal, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Meeting details, for the host and invitees only' })
  @ApiOkResponse({ type: MeetingDto })
  @ApiNotFoundResponse({ description: 'No such meeting, or you are not the host or an invitee.' })
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MeetingDto> {
    return this.meetings.get(principal, id);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Change the title, time or invitees of a meeting that has not started',
    description:
      'Only the host or an organization admin. `invitees` is the full list after the change. Changing the time or the invitees announces meeting.rescheduled or meeting.invitees_changed to other modules. Repeating a request changes nothing.',
  })
  @ApiOkResponse({ type: MeetingDto })
  @ApiBadRequestResponse({
    description: 'Nothing to change, or an invalid title, time or invitee.',
  })
  @ApiForbiddenResponse({ description: 'You are invited to this meeting but do not host it.' })
  @ApiNotFoundResponse({ description: 'No such meeting, or you are not the host or an invitee.' })
  @ApiConflictResponse({
    description:
      'The meeting is live, ended or cancelled, or an invitee you are removing is in the room.',
  })
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateMeetingDto,
  ): Promise<MeetingDto> {
    return this.meetings.update(principal, id, body);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Cancel a meeting that has not started',
    description:
      'Only the host or an organization admin. Safe to repeat. Announces meeting.cancelled to other modules. A live or ended meeting cannot be cancelled.',
  })
  @ApiOkResponse({ type: MeetingDto })
  @ApiForbiddenResponse({ description: 'You are invited to this meeting but do not host it.' })
  @ApiNotFoundResponse({ description: 'No such meeting, or you are not the host or an invitee.' })
  @ApiConflictResponse({ description: 'The meeting is live or has ended.' })
  cancel(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MeetingDto> {
    return this.meetings.cancel(principal, id);
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @Roles('host', 'org_admin')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'End a meeting for everyone',
    description:
      'Disconnects everyone in the room and marks the meeting ended. Safe to repeat. Tokens already issued stay valid until they expire (minutes) but the meeting cannot be joined again.',
  })
  @ApiOkResponse({ type: MeetingDto })
  @ApiNotFoundResponse({
    description: 'No such meeting, or you are not its host or an organization admin.',
  })
  @ApiConflictResponse({ description: 'The meeting was cancelled.' })
  @ApiServiceUnavailableResponse({
    description: 'The media server could not be reached. Nothing changed; try again.',
  })
  end(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MeetingDto> {
    return this.meetings.end(principal, id);
  }

  @Post(':code/join')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Join a meeting by its code',
    description:
      'Checks that you are the host or an invitee, then returns a short-lived token for the meeting room. An unknown code and a meeting you were not invited to give the same 404.',
  })
  @ApiOkResponse({ type: JoinMeetingResponseDto })
  @ApiAcceptedResponse({
    type: MemberWaitingDto,
    description:
      'The meeting has a waiting room and the host has not admitted you yet. Join again after being admitted.',
  })
  @ApiNotFoundResponse({ description: 'No such meeting, or you are not the host or an invitee.' })
  @ApiForbiddenResponse({ description: 'Wrong passcode, or the host did not admit you.' })
  @ApiConflictResponse({ description: 'The meeting has not opened yet.' })
  @ApiGoneResponse({ description: 'The meeting was cancelled or has ended.' })
  async join(
    @CurrentPrincipal() principal: Principal,
    @Param('code') code: string,
    @Body() body: JoinMeetingDto,
    @Res({ passthrough: true }) reply: StatusReply,
  ): Promise<JoinMeetingResponseDto | MemberWaitingDto> {
    const result = await this.joinService.join(principal, code, body);
    // 200 with a token, or 202 while waiting: a client must not mistake one for the other.
    void reply.code(result.status === 'waiting' ? HttpStatus.ACCEPTED : HttpStatus.OK);
    return result;
  }
}
