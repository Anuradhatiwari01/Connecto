import type { Prisma } from '@prisma/client';

import type { Principal } from '../auth';

/** The caller as the meetings module needs to see them: who they are and where they belong. */
export interface Viewer {
  id: string;
  email: string;
  name: string;
  organizationId: string;
}

export function viewerOf(principal: Principal): Viewer {
  return {
    id: principal.userId,
    email: principal.email,
    name: principal.name,
    organizationId: principal.organizationId,
  };
}

/** Prisma filter for "the host, or someone invited by user id or email". */
export function visibleTo(user: Viewer): Prisma.MeetingWhereInput {
  return {
    OR: [
      { hostId: user.id },
      {
        participants: {
          some: { OR: [{ userId: user.id }, { inviteEmail: user.email }] },
        },
      },
    ],
  };
}
