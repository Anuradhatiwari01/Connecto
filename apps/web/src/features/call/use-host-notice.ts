'use client';

import { HOST_CAMERA_OFF_REQUEST_TOPIC } from '@connecto/shared';
import { useRoomContext } from '@livekit/components-react';
import { ParticipantEvent, RoomEvent, Track, type TrackPublication } from 'livekit-client';
import { useEffect, useState, type RefObject } from 'react';

export type HostNoticeKind = 'muted' | 'camera-off-requested';

/**
 * What the host did to you that you should hear about: your microphone was muted, or you were
 * asked to turn your camera off. Being removed is not here, because it ends the call and the call
 * view explains it. Must be used inside <LiveKitRoom>.
 *
 * The media server mutes a microphone with the same event as your own mute button, so `selfMuting`
 * must be true while that button is working, or your own mute would read as the host's.
 */
export function useHostNotice(selfMuting: RefObject<boolean>) {
  const room = useRoomContext();
  const [notice, setNotice] = useState<HostNoticeKind | null>(null);

  useEffect(() => {
    const me = room.localParticipant;
    const onMuted = (publication: TrackPublication) => {
      if (publication.source === Track.Source.Microphone && !selfMuting.current) {
        setNotice('muted');
      }
    };
    const onData = (_payload: Uint8Array, _from?: unknown, _kind?: unknown, topic?: string) => {
      if (topic === HOST_CAMERA_OFF_REQUEST_TOPIC) setNotice('camera-off-requested');
    };
    me.on(ParticipantEvent.TrackMuted, onMuted);
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      me.off(ParticipantEvent.TrackMuted, onMuted);
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, selfMuting]);

  return { notice, dismiss: () => setNotice(null) };
}
