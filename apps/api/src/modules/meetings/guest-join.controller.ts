import { Body, Controller, HttpStatus, Post, Res } from '@nestjs/common';
import {
  ApiAcceptedResponse,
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
import { GuestJoinDto, GuestJoinResponseDto, GuestWaitingDto } from './dto/guest.dto';
import { GuestJoinService } from './guest-join.service';

/** The one thing the controller needs from the reply object, kept framework-neutral. */
interface StatusReply {
  code(statusCode: number): unknown;
}

@ApiTags('meetings')
@Controller('meetings/join')
export class GuestJoinController {
  constructor(private readonly guests: GuestJoinService) {}

  @Post('guest')
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Join a meeting with an invite link, without an account',
    description:
      'The token is the one from the guest link. Returns a media token for that one meeting and a guest credential that opens that meeting’s chat and nothing else. A wrong, expired or revoked token gives the same 404 as an unknown meeting. Passcode, waiting room and meeting state are checked as for any invitee.',
  })
  @ApiOkResponse({ type: GuestJoinResponseDto })
  @ApiAcceptedResponse({
    type: GuestWaitingDto,
    description:
      'The meeting has a waiting room and the host has not admitted the guest yet. Join again after being admitted.',
  })
  @ApiNotFoundResponse({
    description: 'No such link: unknown, expired, revoked or already used by an account.',
  })
  @ApiForbiddenResponse({ description: 'Wrong passcode, or the host did not admit you.' })
  @ApiConflictResponse({ description: 'The meeting has not opened yet.' })
  @ApiGoneResponse({ description: 'The meeting was cancelled or has ended.' })
  @ApiTooManyRequestsResponse({
    description: 'More than 10 attempts in a minute from one address.',
  })
  async join(
    @Body() body: GuestJoinDto,
    @Res({ passthrough: true }) reply: StatusReply,
  ): Promise<GuestJoinResponseDto | GuestWaitingDto> {
    const result = await this.guests.join(body);
    // 200 with a token, or 202 while the guest waits: a client must not mistake one for the other.
    void reply.code(result.status === 'waiting' ? HttpStatus.ACCEPTED : HttpStatus.OK);
    return result;
  }
}
