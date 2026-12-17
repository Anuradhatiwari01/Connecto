'use client';

import {
  isTrackReference,
  useConnectionQualityIndicator,
  useIsSpeaking,
  VideoTrack,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import { ConnectionQuality } from 'livekit-client';

import { cn } from '@/lib/utils';
import { TileView } from './TileView';
import { useMicMuted } from './use-mic-muted';

/** Connects one tile to LiveKit: who it is, whether they are speaking, muted, or on a poor line. */
export function ParticipantTile({
  trackRef,
  reconnecting,
  compact = false,
}: {
  trackRef: TrackReferenceOrPlaceholder;
  reconnecting: boolean;
  compact?: boolean;
}) {
  const { participant } = trackRef;
  const speaking = useIsSpeaking(participant);
  const micMuted = useMicMuted(participant);
  const { quality } = useConnectionQualityIndicator({ participant });

  // A placeholder means this person has no camera track yet. A muted one means they turned it off.
  const cameraOn = isTrackReference(trackRef) && !trackRef.publication.isMuted;
  const name = participant.name || participant.identity;

  return (
    <TileView
      name={participant.isLocal ? `${name} (You)` : name}
      video={
        cameraOn ? (
          <VideoTrack
            trackRef={trackRef}
            // Your own camera is mirrored, like a mirror, as DESIGN.md 5.4 asks.
            className={cn('size-full object-cover', participant.isLocal && '-scale-x-100')}
          />
        ) : null
      }
      micMuted={micMuted}
      speaking={speaking && !micMuted}
      reconnecting={reconnecting}
      compact={compact}
      poorConnection={quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost}
    />
  );
}
