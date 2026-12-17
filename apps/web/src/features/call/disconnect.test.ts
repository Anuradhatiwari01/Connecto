import { DisconnectReason } from 'livekit-client';
import { describe, expect, it } from 'vitest';

import { describeDisconnect } from './disconnect';

describe('describeDisconnect', () => {
  it.each([DisconnectReason.ROOM_DELETED, DisconnectReason.ROOM_CLOSED])(
    'says the consultation ended, with nothing to rejoin (%s)',
    (reason) => {
      const notice = describeDisconnect(reason);
      expect(notice.title).toBe('This consultation has ended');
      expect(notice.canRejoin).toBe(false);
    },
  );

  it('explains a second sign in', () => {
    const notice = describeDisconnect(DisconnectReason.DUPLICATE_IDENTITY);
    expect(notice.title).toBe('You joined from somewhere else');
    expect(notice.canRejoin).toBe(true);
  });

  it('says when the host removed you, and does not offer to rejoin', () => {
    const notice = describeDisconnect(DisconnectReason.PARTICIPANT_REMOVED);
    expect(notice.title).toBe('You were removed from the consultation');
    expect(notice.canRejoin).toBe(false);
  });

  it.each([
    undefined,
    DisconnectReason.UNKNOWN_REASON,
    DisconnectReason.JOIN_FAILURE,
    DisconnectReason.CONNECTION_TIMEOUT,
  ])('says what to do after any other disconnect (%s)', (reason) => {
    const notice = describeDisconnect(reason);
    expect(notice.title).toBe('You were disconnected');
    expect(notice.message).toMatch(/Check your internet/);
    expect(notice.canRejoin).toBe(true);
  });
});
