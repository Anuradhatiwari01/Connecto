import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { User } from '@prisma/client';

import { AllowUnprovisioned, CurrentPrincipal, MaybePrincipal, type Principal } from '../auth';
import { OrganizationsService } from '../organizations';
import { MeDto } from './dto/me.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@ApiTags('me')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly organizations: OrganizationsService,
  ) {}

  @Get()
  @AllowUnprovisioned()
  @ApiOperation({
    summary: 'The signed-in user and their organization',
    description:
      'Call this after signing in. If user and organization are null, the person has no account yet and should create an organization or ask to be invited.',
  })
  @ApiOkResponse({ type: MeDto })
  async getMe(@MaybePrincipal() principal: Principal | undefined): Promise<MeDto> {
    if (!principal) {
      return { user: null, organization: null };
    }
    const user = await this.users.findInOrganization(principal.userId, principal.organizationId);
    return this.toMe(user ?? undefined);
  }

  @Patch()
  @ApiOperation({ summary: 'Update your name and time zone' })
  @ApiOkResponse({ type: MeDto })
  @ApiBadRequestResponse({ description: 'Nothing to update, or an invalid name or time zone.' })
  @ApiForbiddenResponse({ description: 'You have not created or joined an organization yet.' })
  async updateMe(
    @CurrentPrincipal() principal: Principal,
    @Body() body: UpdateProfileDto,
  ): Promise<MeDto> {
    return this.toMe(await this.users.updateProfile(principal, body));
  }

  private async toMe(user: User | undefined): Promise<MeDto> {
    if (!user) {
      return { user: null, organization: null };
    }
    const organization = await this.organizations.findById(user.organizationId);
    if (!organization) {
      // The foreign key makes this unreachable, but never return a half-empty profile.
      throw new Error('User has no organization');
    }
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
