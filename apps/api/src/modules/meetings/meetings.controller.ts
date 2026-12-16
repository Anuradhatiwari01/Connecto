import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentPrincipal, Roles, type Principal } from '../auth';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { ListMeetingsQuery } from './dto/list-meetings.query';
import { MeetingDto, MeetingListDto } from './dto/meeting.dto';
import { MeetingsService } from './meetings.service';

@ApiTags('meetings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetings: MeetingsService) {}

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
}
