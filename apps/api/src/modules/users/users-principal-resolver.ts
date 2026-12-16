import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';

import type { Identity, Principal, PrincipalResolver } from '../auth';
import { UsersService } from './users.service';

export function principalOf(user: User): Principal {
  return {
    userId: user.id,
    subject: user.externalId,
    organizationId: user.organizationId,
    role: user.role,
    email: user.email,
    name: user.name,
  };
}

/** Looks the caller up in the users table. Anyone without a row has not joined an organization. */
@Injectable()
export class UsersPrincipalResolver implements PrincipalResolver {
  constructor(private readonly users: UsersService) {}

  async resolve(identity: Identity): Promise<Principal | null> {
    const user = await this.users.findByExternalId(identity.subject);
    return user ? principalOf(user) : null;
  }
}
