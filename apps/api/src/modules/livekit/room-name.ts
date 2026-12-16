const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The LiveKit room for a meeting. Derived from the meeting id, never from the join
 * code, so the code can be shared in a link without exposing the room, and a token
 * for one meeting cannot be used in another.
 */
export function roomNameForMeeting(meetingId: string): string {
  if (!UUID.test(meetingId)) {
    throw new Error('Meeting id must be a UUID');
  }
  return `meeting-${meetingId.toLowerCase()}`;
}

const ROOM_NAME = /^meeting-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** The inverse of roomNameForMeeting. Null for any room that is not a meeting's. */
export function meetingIdFromRoomName(roomName: string): string | null {
  return ROOM_NAME.exec(roomName)?.[1] ?? null;
}
