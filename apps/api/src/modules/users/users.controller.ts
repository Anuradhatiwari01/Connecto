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

import { CurrentPrincipal, type Principal } from '../auth';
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
  @ApiOperation({ summary: 'The signed-in user and their organization' })
  @ApiOkResponse({ type: MeDto })
  @ApiForbiddenResponse({
    description: 'The account cannot be set up or belongs to another organization.',
  })
  async getMe(@CurrentPrincipal() principal: Principal): Promise<MeDto> {
    return this.toMe(await this.users.findOrProvision(principal));
  }

  @Patch()
  @ApiOperation({ summary: 'Update your name and time zone' })
  @ApiOkResponse({ type: MeDto })
  @ApiBadRequestResponse({ description: 'Nothing to update, or an invalid name or time zone.' })
  @ApiForbiddenResponse({
    description: 'The account cannot be set up or belongs to another organization.',
  })
  async updateMe(
    @CurrentPrincipal() principal: Principal,
    @Body() body: UpdateProfileDto,
  ): Promise<MeDto> {
    return this.toMe(await this.users.updateProfile(principal, body));
  }

  private async toMe(user: User): Promise<MeDto> {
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
