'use client';

import { ParticipantEvent, type Participant } from 'livekit-client';
import { useEffect, useState } from 'react';

const EVENTS = [
  ParticipantEvent.TrackMuted,
  ParticipantEvent.TrackUnmuted,
  ParticipantEvent.TrackPublished,
  ParticipantEvent.TrackUnpublished,
  ParticipantEvent.LocalTrackPublished,
  ParticipantEvent.LocalTrackUnpublished,
] as const;

/**
 * True when the person's microphone is off or not published. Read from the participant itself,
 * because someone who has never turned a microphone on has no audio track to ask about.
 */
export function useMicMuted(participant: Participant): boolean {
  const [muted, setMuted] = useState(() => !participant.isMicrophoneEnabled);

  useEffect(() => {
    const update = () => setMuted(!participant.isMicrophoneEnabled);
    update();
    for (const event of EVENTS) participant.on(event, update);
    return () => {
      for (const event of EVENTS) participant.off(event, update);
    };
  }, [participant]);

  return muted;
}
