import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { Public } from '../auth';
import { GuestJoinDto, GuestJoinResponseDto } from './dto/guest.dto';
import { GuestJoinService } from './guest-join.service';

@ApiTags('meetings')
@Controller('meetings/join')
export class GuestJoinController {
  constructor(private readonly guests: GuestJoinService) {}

  @Post('guest')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Join a meeting with an invite link, without an account',
    description:
      'The token is the one from the guest link. Returns a media token for that one meeting and a guest credential that opens that meeting’s chat and nothing else. A wrong, expired or revoked token gives the same 404 as an unknown meeting. Passcode, waiting room and meeting state are checked as for any invitee.',
  })
  @ApiOkResponse({ type: GuestJoinResponseDto })
  @ApiNotFoundResponse({
    description: 'No such link: unknown, expired, revoked or already used by an account.',
  })
  @ApiForbiddenResponse({ description: 'Wrong passcode, or the host has not admitted you.' })
  @ApiConflictResponse({ description: 'The meeting has not opened yet.' })
  @ApiGoneResponse({ description: 'The meeting was cancelled or has ended.' })
  @ApiTooManyRequestsResponse({
    description: 'More than 10 attempts in a minute from one address.',
  })
  join(@Body() body: GuestJoinDto): Promise<GuestJoinResponseDto> {
    return this.guests.join(body);
  }
}
