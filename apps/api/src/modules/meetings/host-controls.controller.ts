import { Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentPrincipal, type Principal } from '../auth';
import { HostControlsService } from './host-controls.service';

const HOST_ACTION_LIMIT = { default: { limit: 60, ttl: 60_000 } };

@ApiTags('meetings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@ApiNotFoundResponse({ description: 'No such meeting, or the person is not part of it.' })
@ApiForbiddenResponse({
  description: 'Only the host can do this, and the host cannot act on themselves.',
})
@ApiConflictResponse({ description: 'The meeting has ended or was cancelled.' })
@ApiServiceUnavailableResponse({
  description: 'The media server could not be reached. Nothing was done, so try again.',
})
@Controller('meetings/:meetingId/participants/:identity')
export class HostControlsController {
  constructor(private readonly hostControls: HostControlsService) {}

  @Post('mute')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(HOST_ACTION_LIMIT)
  @ApiOperation({
    summary: 'Mute a participant’s microphone',
    description:
      'Only the host. The person can unmute themselves. Someone not in the call has nothing to mute.',
  })
  @ApiNoContentResponse({ description: 'Muted, or nothing to mute.' })
  mute(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('identity', ParseUUIDPipe) identity: string,
  ): Promise<void> {
    return this.hostControls.mute(principal, meetingId, identity);
  }

  @Post('request-camera-off')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(HOST_ACTION_LIMIT)
  @ApiOperation({
    summary: 'Ask a participant to turn their camera off',
    description:
      'Only the host. Sends a data message the person’s app can honour. The camera is never switched off from here.',
  })
  @ApiNoContentResponse({ description: 'The request was sent.' })
  requestCameraOff(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('identity', ParseUUIDPipe) identity: string,
  ): Promise<void> {
    return this.hostControls.requestCameraOff(principal, meetingId, identity);
  }

  @Post('remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(HOST_ACTION_LIMIT)
  @ApiOperation({
    summary: 'Remove a participant from the call',
    description:
      'Only the host. The person is disconnected and refused on any new join until the host admits them again.',
  })
  @ApiNoContentResponse({ description: 'The person is removed, or already was.' })
  remove(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('identity', ParseUUIDPipe) identity: string,
  ): Promise<void> {
    return this.hostControls.remove(principal, meetingId, identity);
  }
}
