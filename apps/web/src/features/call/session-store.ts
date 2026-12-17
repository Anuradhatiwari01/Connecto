import { create } from 'zustand';

/** What the pre-join screen hands to the call screen. */
export interface CallSession {
  meetingId: string;
  /** The join code, so the call screen can send a person back to pre-join after a reload. */
  code: string;
  role: 'host' | 'participant';
  /** Short-lived LiveKit access token for this room. Kept in memory only. */
  token: string;
  /** The LiveKit server to connect to. */
  url: string;
  roomName: string;
  /** The meeting's title, if pre-join could load it. Only used for the heading. */
  title?: string;
  /** When the token stops working (ISO time). Connect before then. */
  expiresAt: string;
  /** The choices made on the pre-join screen. */
  micEnabled: boolean;
  cameraEnabled: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
}

interface CallSessionState {
  session: CallSession | null;
  start(session: CallSession): void;
  clear(): void;
}

/**
 * The room token lives here, in memory, and nowhere else: not in the address bar, localStorage or
 * sessionStorage. A reload empties it, and the call screen then sends the person back to pre-join
 * for a fresh token.
 */
export const useCallSession = create<CallSessionState>()((set) => ({
  session: null,
  start: (session) => set({ session }),
  clear: () => set({ session: null }),
}));
