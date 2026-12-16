import { Injectable } from '@nestjs/common';
import type { OrganizationInvitation, Prisma, UserRole } from '@prisma/client';

import { PrismaService } from '../../prisma';

export interface OrganizationSummary {
  id: string;
  name: string;
}

export const INVITATION_TTL_DAYS = 14;
/** The pending list is not paginated, so it is capped. An admin can revoke to see older ones. */
export const MAX_PENDING_INVITATIONS_LISTED = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Owns the organizations and organization_invitations tables. Other modules reach them only
 * through this service. Methods that take `tx` can join a transaction the caller started.
 */
@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<OrganizationSummary | null> {
    return this.prisma.organization.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
  }

  create(name: string, tx?: Prisma.TransactionClient): Promise<OrganizationSummary> {
    return (tx ?? this.prisma).organization.create({
      data: { name },
      select: { id: true, name: true },
    });
  }

  /** Creates or renews the invitation for this address, so inviting twice never fails. */
  invite(
    organizationId: string,
    invitedById: string,
    email: string,
    role: UserRole,
    now = new Date(),
  ): Promise<OrganizationInvitation> {
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * DAY_MS);
    return this.prisma.organizationInvitation.upsert({
      where: { organizationId_email: { organizationId, email } },
      create: { organizationId, email, role, invitedById, expiresAt },
      update: { role, invitedById, expiresAt, acceptedAt: null },
    });
  }

  listPending(organizationId: string, now = new Date()): Promise<OrganizationInvitation[]> {
    return this.prisma.organizationInvitation.findMany({
      where: { organizationId, acceptedAt: null, expiresAt: { gt: now } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_PENDING_INVITATIONS_LISTED,
    });
  }

  /** Returns false if there was no such pending invitation in this organization. */
  async revoke(organizationId: string, invitationId: string): Promise<boolean> {
    const { count } = await this.prisma.organizationInvitation.deleteMany({
      where: { id: invitationId, organizationId, acceptedAt: null },
    });
    return count > 0;
  }

  /** The oldest unexpired invitation for an address, across organizations. */
  findPendingForEmail(
    email: string,
    now = new Date(),
    tx?: Prisma.TransactionClient,
  ): Promise<OrganizationInvitation | null> {
    return (tx ?? this.prisma).organizationInvitation.findFirst({
      where: { email, acceptedAt: null, expiresAt: { gt: now } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async markAccepted(
    invitationId: string,
    now = new Date(),
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await (tx ?? this.prisma).organizationInvitation.updateMany({
      where: { id: invitationId, acceptedAt: null },
      data: { acceptedAt: now },
    });
  }
}
