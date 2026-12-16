import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, User, UserRole } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { DEFAULT_MEMBERS_PAGE_SIZE } from './dto/members.dto';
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

  /** Display names for some members of an organization, by user id. Unknown ids are left out. */
  async findNames(organizationId: string, ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.user.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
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

  createUser(
    data: {
      externalId: string;
      organizationId: string;
      email: string;
      name: string;
      role: UserRole;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<User> {
    return (tx ?? this.prisma).user.create({ data });
  }

  /** `email` must already be lowercase. */
  findByEmailInOrganization(organizationId: string, email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { organizationId_email: { organizationId, email } },
    });
  }

  /** Members in id order. Ids are time-ordered uuids, so the id is the cursor. */
  async listMembers(
    organizationId: string,
    options: { limit?: number; cursor?: string },
  ): Promise<{ users: User[]; nextCursor: string | null }> {
    const limit = options.limit ?? DEFAULT_MEMBERS_PAGE_SIZE;
    const rows = await this.prisma.user.findMany({
      where: { organizationId, ...(options.cursor ? { id: { gt: options.cursor } } : {}) },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const users = rows.slice(0, limit);
    return { users, nextCursor: rows.length > limit ? (users.at(-1)?.id ?? null) : null };
  }

  /**
   * Changes a member's role. An organization always keeps at least one admin: the check
   * runs under a per-organization lock so two admins cannot demote each other at once.
   */
  changeRole(organizationId: string, userId: string, role: UserRole): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId}))`;

      const target = await tx.user.findFirst({ where: { id: userId, organizationId } });
      if (!target) {
        throw new NotFoundException('Member not found');
      }
      if (target.role === 'org_admin' && role !== 'org_admin') {
        const admins = await tx.user.count({ where: { organizationId, role: 'org_admin' } });
        if (admins <= 1) {
          throw new ConflictException('An organization needs at least one admin');
        }
      }
      return tx.user.update({ where: { id: target.id, organizationId }, data: { role } });
    });
  }
}
