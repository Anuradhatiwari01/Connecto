import { HOST_CAMERA_OFF_REQUEST_TOPIC } from '@connecto/shared';
import { act, renderHook } from '@testing-library/react';
import { ParticipantEvent, RoomEvent, Track } from 'livekit-client';
import { describe, expect, it, vi } from 'vitest';

import { FakeParticipant, FakeRoom } from '@/testing/fake-livekit';
import { useHostNotice } from './use-host-notice';

const { lk } = vi.hoisted(() => ({ lk: { room: undefined as unknown } }));
vi.mock('@livekit/components-react', () => ({ useRoomContext: () => lk.room }));

const mic = { source: Track.Source.Microphone };
const camera = { source: Track.Source.Camera };

function setup() {
  const room = new FakeRoom(new FakeParticipant('me', 'Alice', true));
  lk.room = room;
  const selfMuting = { current: false };
  const hook = renderHook(() => useHostNotice(selfMuting));
  return { room, selfMuting, ...hook };
}

const muteMic = (room: FakeRoom, publication: object = mic) =>
  act(() => room.localParticipant.emit(ParticipantEvent.TrackMuted, publication));

describe('useHostNotice', () => {
  it('has nothing to say at first', () => {
    expect(setup().result.current.notice).toBeNull();
  });

  it('notices a microphone muted from outside', () => {
    const { room, result } = setup();

    muteMic(room);

    expect(result.current.notice).toBe('muted');
  });

  it('stays quiet when you press your own mute button', () => {
    const { room, selfMuting, result } = setup();

    selfMuting.current = true;
    muteMic(room);

    expect(result.current.notice).toBeNull();
  });

  it('ignores a muted camera', () => {
    const { room, result } = setup();

    muteMic(room, camera);

    expect(result.current.notice).toBeNull();
  });

  it('notices a request to turn the camera off', () => {
    const { room, result } = setup();

    act(() =>
      room.emit(
        RoomEvent.DataReceived,
        new Uint8Array(),
        undefined,
        undefined,
        HOST_CAMERA_OFF_REQUEST_TOPIC,
      ),
    );

    expect(result.current.notice).toBe('camera-off-requested');
  });

  it('ignores data on other topics', () => {
    const { room, result } = setup();

    act(() => room.emit(RoomEvent.DataReceived, new Uint8Array(), undefined, undefined, 'chat'));

    expect(result.current.notice).toBeNull();
  });

  it('clears the notice when dismissed', () => {
    const { room, result } = setup();
    muteMic(room);

    act(() => result.current.dismiss());

    expect(result.current.notice).toBeNull();
  });

  it('stops listening when the call goes away', () => {
    const { room, unmount } = setup();

    unmount();

    expect(room.listenerCount()).toBe(0);
    expect(room.localParticipant.listenerCount()).toBe(0);
  });
});
