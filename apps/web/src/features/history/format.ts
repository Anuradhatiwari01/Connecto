import type { Meeting, MeetingParticipant } from '@/features/meetings';

/** "Under a minute", "45 min", "1 h", "1 h 5 min". Seconds are dropped, not rounded up. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return 'Under a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** What happened to the meeting, in words. A past meeting that never opened was not held. */
export function outcomeLabel(meeting: Pick<Meeting, 'status'>): string {
  switch (meeting.status) {
    case 'ended':
      return 'Ended';
    case 'cancelled':
      return 'Cancelled';
    case 'live':
      return 'Still in progress';
    case 'scheduled':
      return 'Did not take place';
  }
}

/** When it took place: the start if it opened, else the plan, else when it was made. */
export function whenOf(meeting: Pick<Meeting, 'startedAt' | 'scheduledAt' | 'createdAt'>): string {
  return meeting.startedAt ?? meeting.scheduledAt ?? meeting.createdAt;
}

/** The name to show for someone: their name, or their email until they have an account. */
export function displayName(participant: Pick<MeetingParticipant, 'name' | 'email'>): string {
  return participant.name?.trim() || participant.email;
}

/** "Ana", "Ana and Ben", "Ana, Ben and 2 others". Names come in the order the API gives them. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  const shown = names.slice(0, 2);
  const more = names.length - shown.length;
  return `${shown.join(', ')} and ${more} ${more === 1 ? 'other' : 'others'}`;
}

/**
 * Who took part, for the list. The API lists the people the host invited, not the host, so these
 * are the invitees who joined. Only the host is shown them: an invitee gets just their own entry,
 * so for them this is null rather than a misleading list of one.
 */
export function attendeesOf(meeting: Meeting): string | null {
  if (!meeting.isHost) return null;
  if (meeting.participants.length === 0) return 'No one else was invited';
  const joined = meeting.participants.filter((p) => p.joinedAt !== null);
  if (joined.length === 0) return 'No invitee joined';
  return joinNames(joined.map(displayName));
}
