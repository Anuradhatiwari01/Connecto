import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma';

export interface OrganizationSummary {
  id: string;
  name: string;
}

/** Owns the organizations table. Other modules read organizations only through this service. */
@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<OrganizationSummary | null> {
    return this.prisma.organization.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
  }
}
