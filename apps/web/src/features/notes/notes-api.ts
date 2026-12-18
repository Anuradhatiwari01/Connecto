import { api } from '@/features/auth/api';

/** The caller's own note on one meeting. `updatedAt` is null until the first save. */
export interface Note {
  meetingId: string;
  text: string;
  updatedAt: string | null;
}

/** The API refuses longer notes. */
export const MAX_NOTE_LENGTH = 20_000;

const path = (meetingId: string) => `/meetings/${encodeURIComponent(meetingId)}/notes`;

export const getNote = (meetingId: string) => api.get<Note>(path(meetingId));

/**
 * Saves the whole note. `lastSeen` is the `updatedAt` this person last read or saved: if the note
 * changed since, nothing is written and the API answers 409. Without one (a first save) it writes.
 */
export const putNote = (meetingId: string, text: string, lastSeen: string | null) =>
  api.put<Note>(path(meetingId), lastSeen ? { text, updatedAt: lastSeen } : { text });
