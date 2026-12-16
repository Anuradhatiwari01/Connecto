import { BadRequestException } from '@nestjs/common';

export interface MeetingCursor {
  /** The meeting's start time: scheduled time, or creation time for an instant meeting. */
  startTime: Date;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opaque to clients. Clients pass back what they were given and nothing else. */
export function encodeCursor({ startTime, id }: MeetingCursor): string {
  return Buffer.from(JSON.stringify({ t: startTime.toISOString(), id })).toString('base64url');
}

export function decodeCursor(cursor: string): MeetingCursor {
  const invalid = new BadRequestException('Invalid cursor');
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalid;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw invalid;
  }
  const { t, id } = parsed as Record<string, unknown>;
  const startTime = typeof t === 'string' ? new Date(t) : undefined;
  if (!startTime || Number.isNaN(startTime.getTime()) || typeof id !== 'string' || !UUID.test(id)) {
    throw invalid;
  }
  return { startTime, id };
}
