import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { OrganizationInvitation } from '@prisma/client';

import { CurrentPrincipal, Roles, type Principal } from '../auth';
import { CreateInvitationDto, InvitationDto, InvitationListDto } from './dto/invitation.dto';
import { OnboardingService } from './onboarding.service';

@ApiTags('organizations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@ApiForbiddenResponse({ description: 'Only organization admins can manage invitations.' })
@Roles('org_admin')
@Controller('organizations/me/invitations')
export class InvitationsController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Invite someone by email',
    description:
      'Whoever signs in with this verified email within 14 days joins with the given role. Inviting the same address again renews the invitation. No email is sent yet: share the sign-in link yourself.',
  })
  @ApiCreatedResponse({ type: InvitationDto })
  @ApiBadRequestResponse({ description: 'Invalid email or role.' })
  @ApiConflictResponse({ description: 'That person is already a member.' })
  async create(
    @CurrentPrincipal() principal: Principal,
    @Body() body: CreateInvitationDto,
  ): Promise<InvitationDto> {
    return toDto(await this.onboarding.invite(principal, body.email, body.role ?? 'participant'));
  }

  @Get()
  @ApiOperation({ summary: 'Invitations that have not been accepted or expired' })
  @ApiOkResponse({ type: InvitationListDto })
  async list(@CurrentPrincipal() principal: Principal): Promise<InvitationListDto> {
    return { data: (await this.onboarding.listInvitations(principal)).map(toDto) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a pending invitation' })
  @ApiNoContentResponse({ description: 'Revoked.' })
  @ApiNotFoundResponse({ description: 'No such pending invitation in your organization.' })
  async revoke(
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.onboarding.revokeInvitation(principal, id);
  }
}

function toDto(invitation: OrganizationInvitation): InvitationDto {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt.toISOString(),
    createdAt: invitation.createdAt.toISOString(),
  };
}
