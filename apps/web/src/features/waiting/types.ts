/** Mirrors the API's waiting room DTOs (GET /meetings/:id/waiting) and socket events. */
export interface WaitingEntry {
  /** The invitee's id. It is what Admit and Deny act on. */
  participantId: string;
  name: string;
  /** Joined with a guest link, so has no account. */
  guest: boolean;
  /** When they started waiting (ISO time). The list is oldest first. */
  waitingSince: string;
}

export interface WaitingList {
  items: WaitingEntry[];
}

/** What a join call says to someone who is waiting: keep waiting, or go on. */
export type WaitingCheck = 'waiting' | 'admitted';
