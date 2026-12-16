import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type OrganizationInvitation, type User } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Identity, Principal, PrincipalResolver } from '../auth';
import { OrganizationsService, type OrganizationSummary } from '../organizations';
import { principalOf, UsersService } from '../users';

const MAX_NAME_LENGTH = 100;

/**
 * Turns a verified identity into a member of an organization, in the only two ways that exist:
 * creating a new organization, or accepting an invitation sent to the identity's verified email.
 * It sits above the users and organizations modules so neither depends on the other.
 */
@Injectable()
export class OnboardingService implements PrincipalResolver {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly organizations: OrganizationsService,
  ) {}

  /** Called on every authenticated request. Accepts a pending invitation on the first one. */
  async resolve(identity: Identity): Promise<Principal | null> {
    const existing = await this.users.findByExternalId(identity.subject);
    if (existing) {
      return principalOf(existing);
    }
    if (!identity.email || !identity.emailVerified) {
      return null;
    }
    const invitation = await this.organizations.findPendingForEmail(identity.email);
    if (!invitation) {
      // A parallel first request may have just accepted it, which also hides it from us.
      const joined = await this.users.findByExternalId(identity.subject);
      return joined ? principalOf(joined) : null;
    }
    const user = await this.acceptInvitation(identity, identity.email, invitation);
    return user ? principalOf(user) : null;
  }

  /** Creates an organization with the caller as its first admin. */
  async createOrganization(
    identity: Identity,
    name: string,
  ): Promise<{ user: User; organization: OrganizationSummary }> {
    const email = this.verifiedEmail(identity);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const organization = await this.organizations.create(name, tx);
        const user = await this.users.createUser(
          {
            externalId: identity.subject,
            organizationId: organization.id,
            email,
            name: displayName(identity, email),
            role: 'org_admin',
          },
          tx,
        );
        return { user, organization };
      });
    } catch (error) {
      // A second request from the same person lost the race: they already have an account.
      if (isUniqueViolation(error)) {
        throw new ConflictException('You already belong to an organization');
      }
      throw error;
    }
  }

  async invite(
    principal: Principal,
    email: string,
    role: OrganizationInvitation['role'],
  ): Promise<OrganizationInvitation> {
    if (await this.users.findByEmailInOrganization(principal.organizationId, email)) {
      throw new ConflictException('That person is already a member');
    }
    return this.organizations.invite(principal.organizationId, principal.userId, email, role);
  }

  listInvitations(principal: Principal): Promise<OrganizationInvitation[]> {
    return this.organizations.listPending(principal.organizationId);
  }

  async revokeInvitation(principal: Principal, invitationId: string): Promise<void> {
    if (!(await this.organizations.revoke(principal.organizationId, invitationId))) {
      throw new NotFoundException('Invitation not found');
    }
  }

  private verifiedEmail(identity: Identity): string {
    if (!identity.email || !identity.emailVerified) {
      throw new ForbiddenException('Verify your email address before creating an organization');
    }
    return identity.email;
  }

  /** Safe to run concurrently: the unique external id lets exactly one request create the user. */
  private async acceptInvitation(
    identity: Identity,
    email: string,
    invitation: OrganizationInvitation,
  ): Promise<User | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await this.users.createUser(
          {
            externalId: identity.subject,
            organizationId: invitation.organizationId,
            email,
            name: displayName(identity, email),
            role: invitation.role,
          },
          tx,
        );
        await this.organizations.markAccepted(invitation.id, new Date(), tx);
        return user;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      // Either a parallel request already accepted it for this person, or someone else
      // already holds this email in that organization. Never merge accounts on an email match.
      const winner = await this.users.findByExternalId(identity.subject);
      if (!winner) {
        this.logger.warn(`Invitation ${invitation.id} not accepted: email already in use`);
      }
      return winner;
    }
  }
}

function displayName(identity: Identity, email: string): string {
  const name = identity.name ?? email.split('@')[0] ?? email;
  return name.slice(0, MAX_NAME_LENGTH);
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
