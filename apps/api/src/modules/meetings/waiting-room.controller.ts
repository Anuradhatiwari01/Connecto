import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentPrincipal, type Principal } from '../auth';
import { WaitingListDto } from './dto/waiting-room.dto';
import { WaitingRoomService } from './waiting-room.service';

@ApiTags('meetings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@ApiNotFoundResponse({
  description: 'No such meeting or invitee, or you are not the host or an invitee.',
})
@ApiForbiddenResponse({ description: 'You are invited to this meeting but do not host it.' })
@Controller('meetings/:meetingId/waiting')
export class WaitingRoomController {
  constructor(private readonly waitingRoom: WaitingRoomService) {}

  @Get()
  @ApiOperation({
    summary: 'Who is waiting to be admitted',
    description:
      'Only the host. Oldest first. The same people arrive live as waiting.joined and leave as waiting.left on the chat socket (after waiting.watch).',
  })
  @ApiOkResponse({ type: WaitingListDto })
  list(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<WaitingListDto> {
    return this.waitingRoom.list(principal, meetingId);
  }

  @Post(':participantId/admit')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Let a waiting invitee in',
    description:
      'Only the host. The invitee then joins as usual and gets a normal token. Safe to repeat. Also reverses a denial.',
  })
  @ApiNoContentResponse({ description: 'The invitee is admitted, or already was.' })
  @ApiConflictResponse({ description: 'The meeting has ended or was cancelled.' })
  admit(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('participantId', ParseUUIDPipe) participantId: string,
  ): Promise<void> {
    return this.waitingRoom.admit(principal, meetingId, participantId);
  }

  @Post(':participantId/deny')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Refuse a waiting invitee',
    description:
      'Only the host. The invitee’s join answers 403 from then on, until the host admits them. Safe to repeat.',
  })
  @ApiNoContentResponse({ description: 'The invitee is denied, or already was.' })
  @ApiConflictResponse({
    description: 'The meeting has ended or was cancelled, or the person is already admitted.',
  })
  deny(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('participantId', ParseUUIDPipe) participantId: string,
  ): Promise<void> {
    return this.waitingRoom.deny(principal, meetingId, participantId);
  }
}
