import type { WaitingEntry } from './types';

/** How long someone has waited, in words a host can scan: "just now", "3 min". */
export function formatWaited(since: string, now: number): string {
  const minutes = Math.floor((now - new Date(since).getTime()) / 60_000);
  if (!(minutes >= 1)) return 'just now';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

/** What a screen reader says when the waiting list changes. Empty when nobody waits. */
export function waitingAnnouncement(entries: readonly WaitingEntry[]): string {
  const [first, ...rest] = entries;
  if (!first) return '';
  if (rest.length === 0) return `${first.name} is waiting to be admitted.`;
  const others = rest.length === 1 ? '1 other' : `${rest.length} others`;
  return `${first.name} and ${others} are waiting to be admitted.`;
}
