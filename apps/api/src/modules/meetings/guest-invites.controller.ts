import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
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
import { GuestInviteDto, GuestInviteRequestDto } from './dto/guest.dto';
import { GuestInviteService } from './guest-invite.service';

@ApiTags('meetings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@ApiNotFoundResponse({
  description: 'No such meeting or invitee, or you are not the host or an invitee.',
})
@ApiForbiddenResponse({ description: 'You are invited to this meeting but do not host it.' })
@Controller('meetings/:meetingId/guest-invites')
export class GuestInvitesController {
  constructor(private readonly invites: GuestInviteService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Make a guest link for an invitee without an account',
    description:
      'Only the host or an organization admin. The invitee must already be on the meeting. The token is shown once. Calling again replaces the link, so the old one stops working.',
  })
  @ApiOkResponse({ type: GuestInviteDto })
  @ApiConflictResponse({
    description: 'The meeting has ended or was cancelled, or the invitee has an account.',
  })
  issue(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() body: GuestInviteRequestDto,
  ): Promise<GuestInviteDto> {
    return this.invites.issue(principal, meetingId, body.email);
  }

  @Post('revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Revoke an invitee’s guest link',
    description:
      'Only the host or an organization admin. The link stops working and the guest’s open session ends at its next request. Safe to repeat.',
  })
  @ApiNoContentResponse({ description: 'The link is revoked, or there was none.' })
  @ApiConflictResponse({ description: 'The meeting has ended or was cancelled.' })
  revoke(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() body: GuestInviteRequestDto,
  ): Promise<void> {
    return this.invites.revoke(principal, meetingId, body.email);
  }
}
