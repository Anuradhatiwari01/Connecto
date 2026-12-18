import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Note } from '@prisma/client';

import { PrismaService } from '../../prisma';
import type { Principal } from '../auth';
import { MeetingAccessService } from '../meetings';
import type { NoteDto } from './dto/note.dto';

/**
 * Owns the notes table. A note belongs to one person and is never shown to anyone else, the host
 * included. Note text is consultation data: it is stored and returned, never logged and never put
 * in an error message.
 */
@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MeetingAccessService,
  ) {}

  /** The caller's own note, or an empty one when they have not written any. */
  async get(principal: Principal, meetingId: string): Promise<NoteDto> {
    await this.requireAccess(principal, meetingId);
    const note = await this.prisma.note.findFirst({ where: ownNote(principal, meetingId) });
    return toDto(meetingId, note);
  }

  /**
   * Saves the caller's note. With `lastSeen` the save only goes through if the note is still the
   * one the caller read; without it the note is overwritten (last write wins).
   */
  async save(
    principal: Principal,
    meetingId: string,
    text: string,
    lastSeen?: Date,
  ): Promise<NoteDto> {
    const access = await this.requireAccess(principal, meetingId);
    if (access.status === 'cancelled') {
      throw new GoneException('This meeting was cancelled');
    }

    if (lastSeen) {
      const { count } = await this.prisma.note.updateMany({
        where: { ...ownNote(principal, meetingId), updatedAt: lastSeen },
        data: { body: text },
      });
      if (count === 0) {
        throw new ConflictException('The note was changed since you last read it');
      }
      const saved = await this.prisma.note.findFirstOrThrow({
        where: ownNote(principal, meetingId),
      });
      return toDto(meetingId, saved);
    }

    const saved = await this.prisma.note.upsert({
      where: { meetingId_userId: { meetingId: access.meetingId, userId: principal.userId } },
      create: {
        organizationId: principal.organizationId,
        meetingId: access.meetingId,
        userId: principal.userId,
        body: text,
      },
      update: { body: text },
    });
    return toDto(meetingId, saved);
  }

  /** Notes are for members. The meeting is found through the meetings module, never its tables. */
  private async requireAccess(principal: Principal, meetingId: string) {
    const access = await this.access.find(principal, meetingId);
    if (!access) {
      throw new NotFoundException('Meeting not found');
    }
    if (!access.admitted) {
      throw new ForbiddenException('You have not been admitted to this meeting');
    }
    return access;
  }
}

/** Every note query is for the caller's own note, in the caller's organization. */
function ownNote(principal: Principal, meetingId: string) {
  return { meetingId, userId: principal.userId, organizationId: principal.organizationId };
}

function toDto(meetingId: string, note: Note | null): NoteDto {
  return {
    meetingId,
    text: note?.body ?? '',
    updatedAt: note?.updatedAt.toISOString() ?? null,
  };
}
