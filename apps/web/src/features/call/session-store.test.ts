import { afterEach, describe, expect, it, vi } from 'vitest';

import { useCallSession, type CallSession } from './session-store';

const session: CallSession = {
  meetingId: 'm1',
  code: 'k3mq-x7dp-2wzn-hb4a',
  role: 'host',
  token: 'room-token',
  url: 'wss://media.example.com',
  roomName: 'meeting-m1',
  expiresAt: '2026-12-17T12:05:00.000Z',
  micEnabled: true,
  cameraEnabled: false,
  audioDeviceId: 'mic1',
};

describe('call session store', () => {
  afterEach(() => useCallSession.getState().clear());

  it('starts empty, holds a session, and clears it', () => {
    expect(useCallSession.getState().session).toBeNull();

    useCallSession.getState().start(session);
    expect(useCallSession.getState().session).toEqual(session);

    useCallSession.getState().clear();
    expect(useCallSession.getState().session).toBeNull();
  });

  it('keeps the token in memory only', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    useCallSession.getState().start(session);

    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });
});
