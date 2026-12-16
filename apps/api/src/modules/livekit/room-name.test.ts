import { describe, expect, it } from 'vitest';

import { meetingIdFromRoomName, roomNameForMeeting } from './room-name';

describe('roomNameForMeeting', () => {
  it('derives a stable name from the meeting id', () => {
    const id = '0192F6A0-0000-7000-8000-000000000001';
    expect(roomNameForMeeting(id)).toBe('meeting-0192f6a0-0000-7000-8000-000000000001');
    expect(roomNameForMeeting(id)).toBe(roomNameForMeeting(id.toLowerCase()));
  });

  it('gives different meetings different rooms', () => {
    expect(roomNameForMeeting('0192f6a0-0000-7000-8000-000000000001')).not.toBe(
      roomNameForMeeting('0192f6a0-0000-7000-8000-000000000002'),
    );
  });

  it.each(['', 'abc', 'k3mq-x7dp-2wzn-hb4a', '../other-room', 'meeting-0192f6a0'])(
    'refuses %j, so a join code or path can never name a room',
    (value) => {
      expect(() => roomNameForMeeting(value)).toThrow('UUID');
    },
  );
});

describe('meetingIdFromRoomName', () => {
  it('reverses roomNameForMeeting', () => {
    const id = '0192f6a0-0000-7000-8000-000000000001';
    expect(meetingIdFromRoomName(roomNameForMeeting(id))).toBe(id);
  });

  it.each([
    '',
    'meeting-',
    'meeting-abc',
    'room-0192f6a0-0000-7000-8000-000000000001',
    'meeting-0192f6a0-0000-7000-8000-000000000001-x',
    ' meeting-0192f6a0-0000-7000-8000-000000000001',
  ])('returns null for %j', (value) => {
    expect(meetingIdFromRoomName(value)).toBeNull();
  });
});
