/** Mirrors the API's meeting DTOs (GET /meetings, POST /meetings). */
export type MeetingStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

export interface MeetingParticipant {
  id: string;
  email: string;
  role: 'host' | 'participant';
  name: string | null;
  joinedAt: string | null;
  leftAt: string | null;
}

export interface Meeting {
  id: string;
  title: string;
  joinCode: string;
  joinUrl: string;
  /** Null for an instant meeting. */
  scheduledAt: string | null;
  status: MeetingStatus;
  isHost: boolean;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  participants: MeetingParticipant[];
}

export interface MeetingList {
  items: Meeting[];
  nextCursor: string | null;
}

export interface CreateMeetingBody {
  title: string;
  /** ISO 8601 with a UTC offset. Left out for an instant meeting. */
  scheduledAt?: string;
  invitees?: string[];
}

/** PATCH /meetings/:id. Send only what changed. `invitees` is the full list after the change. */
export interface UpdateMeetingBody {
  title?: string;
  /** ISO 8601 with a UTC offset. */
  scheduledAt?: string;
  invitees?: string[];
}

/** The part of POST /meetings/:code/join the pre-join page needs to start. The token is dropped. */
export interface JoinCheck {
  meetingId: string;
  role: 'host' | 'participant';
}

/** POST /meetings/:code/join: everything needed to connect to the room. */
export interface JoinResponse extends JoinCheck {
  /** LiveKit access token. Valid for one room and a few minutes. */
  token: string;
  url: string;
  roomName: string;
  /** When the token stops working (ISO time). */
  expiresAt: string;
}
