import { BadRequestException, Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import type { UpdateProfileDto } from './dto/update-profile.dto';

/**
 * Owns the users table. The identity provider owns sign-in; this service keeps the
 * application's account for each identity. Every query is scoped by the caller's
 * organization except the sign-in lookup, which is by the provider's unique user id.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** The account for a verified identity, or null if they have not joined an organization. */
  findByExternalId(subject: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { externalId: subject } });
  }

  findInOrganization(userId: string, organizationId: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { id: userId, organizationId } });
  }

  async updateProfile(principal: Principal, changes: UpdateProfileDto): Promise<User> {
    if (changes.name === undefined && changes.timezone === undefined) {
      throw new BadRequestException('Provide at least one of name or timezone');
    }
    return this.prisma.user.update({
      where: { id: principal.userId, organizationId: principal.organizationId },
      data: { name: changes.name, timezone: changes.timezone },
    });
  }
}
