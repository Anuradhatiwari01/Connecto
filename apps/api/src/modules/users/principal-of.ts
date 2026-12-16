import type { User } from '@prisma/client';

import type { Principal } from '../auth';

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
