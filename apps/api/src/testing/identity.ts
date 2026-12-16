import type { User, UserRole } from '@prisma/client';

import type { PrismaService } from '../prisma';
import type { TestIdp } from './auth-fixtures';

export interface TestUser {
  name: string;
  role?: UserRole;
  organizationId: string;
}

/** Creates the account a signed-in person would have after joining an organization. */
export function seedUser(
  prisma: PrismaService,
  { name, role = 'participant', organizationId }: TestUser,
): Promise<User> {
  return prisma.user.upsert({
    where: { externalId: `idp|${name}` },
    update: {},
    create: {
      externalId: `idp|${name}`,
      organizationId,
      email: `${name}@example.com`,
      name,
      role,
    },
  });
}

/** A token as the identity provider would issue it for the user `name`. */
export function signAs(
  idp: TestIdp,
  name: string,
  claims: Record<string, unknown> = {},
): Promise<string> {
  return idp.sign({
    claims: {
      sub: `idp|${name}`,
      email: `${name}@example.com`,
      email_verified: true,
      name,
      ...claims,
    },
  });
}
