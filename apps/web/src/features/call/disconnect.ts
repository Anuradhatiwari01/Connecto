import { DisconnectReason } from 'livekit-client';

export interface DisconnectNotice {
  title: string;
  message: string;
  /** Whether going back to pre-join could work. False when the meeting is over. */
  canRejoin: boolean;
}

/**
 * What to tell someone whose call stopped without them pressing Leave. LiveKit has already tried
 * to reconnect by the time this is called, so these are final.
 */
export function describeDisconnect(reason: DisconnectReason | undefined): DisconnectNotice {
  switch (reason) {
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return {
        title: 'This consultation has ended',
        message: 'The host ended it for everyone.',
        canRejoin: false,
      };
    case DisconnectReason.DUPLICATE_IDENTITY:
      return {
        title: 'You joined from somewhere else',
        message:
          'This account joined again in another tab or device, so this one was disconnected.',
        canRejoin: true,
      };
    case DisconnectReason.PARTICIPANT_REMOVED:
      return {
        title: 'You were removed from the consultation',
        message: 'The host removed you from this consultation.',
        canRejoin: false,
      };
    default:
      return {
        title: 'You were disconnected',
        message: 'We could not keep your connection to the call. Check your internet, then rejoin.',
        canRejoin: true,
      };
  }
}
