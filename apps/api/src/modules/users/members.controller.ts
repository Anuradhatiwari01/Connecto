import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { User } from '@prisma/client';

import { CurrentPrincipal, Roles, type Principal } from '../auth';
import { ListMembersQuery, MemberDto, MemberListDto, UpdateMemberRoleDto } from './dto/members.dto';
import { UsersService } from './users.service';

@ApiTags('organizations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@ApiForbiddenResponse({ description: 'Only organization admins can manage members.' })
@Roles('org_admin')
@Controller('organizations/me/members')
export class MembersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Members of your organization' })
  @ApiOkResponse({ type: MemberListDto })
  @ApiBadRequestResponse({ description: 'Invalid limit or cursor.' })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query() query: ListMembersQuery,
  ): Promise<MemberListDto> {
    const { users, nextCursor } = await this.users.listMembers(principal.organizationId, query);
    return { data: users.map(toMemberDto), nextCursor };
  }

  @Patch(':userId')
  @ApiOperation({
    summary: "Change a member's role",
    description: 'The last organization admin cannot be demoted.',
  })
  @ApiOkResponse({ type: MemberDto })
  @ApiNotFoundResponse({ description: 'No such member in your organization.' })
  @ApiConflictResponse({ description: 'That would leave the organization without an admin.' })
  async updateRole(
    @CurrentPrincipal() principal: Principal,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() body: UpdateMemberRoleDto,
  ): Promise<MemberDto> {
    return toMemberDto(await this.users.changeRole(principal.organizationId, userId, body.role));
  }
}

function toMemberDto(user: User): MemberDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}
