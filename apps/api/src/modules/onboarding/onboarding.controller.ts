import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { AllowUnprovisioned, CurrentIdentity, type Identity } from '../auth';
import { CreateOrganizationDto } from '../organizations';
import { MeDto } from '../users';
import { OnboardingService } from './onboarding.service';

@ApiTags('organizations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@Controller('organizations')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Post()
  @AllowUnprovisioned()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Create your organization',
    description:
      'For someone who has signed in but has no account yet. They become the first admin. If an invitation to their email is waiting, they have already joined that organization and this returns 409.',
  })
  @ApiCreatedResponse({ type: MeDto })
  @ApiBadRequestResponse({ description: 'Invalid organization name.' })
  @ApiForbiddenResponse({ description: 'Your email address is missing or not verified.' })
  @ApiConflictResponse({ description: 'You already belong to an organization.' })
  async create(
    @CurrentIdentity() identity: Identity,
    @Body() body: CreateOrganizationDto,
  ): Promise<MeDto> {
    const { user, organization } = await this.onboarding.createOrganization(identity, body.name);
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        timezone: user.timezone,
        role: user.role,
        createdAt: user.createdAt.toISOString(),
      },
      organization,
    };
  }
}
