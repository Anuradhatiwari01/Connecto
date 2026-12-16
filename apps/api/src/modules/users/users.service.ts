import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import type { UpdateProfileDto } from './dto/update-profile.dto';

/**
 * Owns the users table. The identity provider owns sign-in; this service keeps
 * the application's profile for each verified identity. Every query is scoped
 * by the caller's organization.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns the caller's user row, creating it the first time a verified token
   * is seen. Safe to call concurrently: the unique external id makes a second
   * insert a no-op. The role is kept in step with the token's role claim.
   */
  async findOrProvision(principal: Principal): Promise<User> {
    const existing = await this.prisma.user.findUnique({
      where: { externalId: principal.subject },
    });
    const user = existing ?? (await this.provision(principal));

    // An identity belongs to one organization. A token naming another one is not trusted.
    if (user.organizationId !== principal.organizationId) {
      throw new ForbiddenException('This account belongs to a different organization');
    }
    if (user.role !== principal.role) {
      return this.prisma.user.update({
        where: { id: user.id, organizationId: user.organizationId },
        data: { role: principal.role },
      });
    }
    return user;
  }

  async updateProfile(principal: Principal, changes: UpdateProfileDto): Promise<User> {
    if (changes.name === undefined && changes.timezone === undefined) {
      throw new BadRequestException('Provide at least one of name or timezone');
    }
    const user = await this.findOrProvision(principal);

    return this.prisma.user.update({
      where: { id: user.id, organizationId: principal.organizationId },
      data: { name: changes.name, timezone: changes.timezone },
    });
  }

  private async provision(principal: Principal): Promise<User> {
    if (!principal.email) {
      throw new ForbiddenException(
        'The identity token has no email, so the account cannot be set up',
      );
    }
    try {
      return await this.prisma.user.upsert({
        where: { externalId: principal.subject },
        update: {},
        create: {
          externalId: principal.subject,
          organizationId: principal.organizationId,
          email: principal.email,
          name: principal.name ?? principal.email.split('@')[0] ?? principal.email,
          role: principal.role,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') {
          throw new ForbiddenException('The organization for this account does not exist');
        }
        if (error.code === 'P2002') {
          // Two first requests can race: the loser hits a unique index and finds the row the
          // winner just created. If there is none, the email belongs to another account.
          const winner = await this.prisma.user.findUnique({
            where: { externalId: principal.subject },
          });
          if (winner) {
            return winner;
          }
          throw new ConflictException('This email is already used by another account');
        }
      }
      throw error;
    }
  }
}
