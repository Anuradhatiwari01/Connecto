import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Meeting } from '@prisma/client';

import type { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { viewerOf } from './viewer';

/** The meeting, if the caller hosts it. An invitee gets a 403, anyone else the 404 of a meeting that is not there. */
export async function findHostedMeeting(
  prisma: PrismaService,
  principal: Principal,
  meetingId: string,
): Promise<Meeting> {
  const user = viewerOf(principal);
  const meeting = await prisma.meeting.findFirst({
    where: { id: meetingId, organizationId: user.organizationId },
    include: {
      participants: {
        where: { OR: [{ userId: user.id }, { inviteEmail: user.email }] },
        select: { id: true },
      },
    },
  });
  if (!meeting) {
    throw new NotFoundException('Meeting not found');
  }
  if (meeting.hostId === user.id) {
    return meeting;
  }
  if (meeting.participants.length === 0) {
    throw new NotFoundException('Meeting not found');
  }
  throw new ForbiddenException('Only the host can do this');
}
