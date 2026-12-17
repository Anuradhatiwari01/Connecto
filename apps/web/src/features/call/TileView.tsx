import { Loader2, Mic, MicOff, SignalLow } from 'lucide-react';
import type { ReactNode } from 'react';

import { NameTag } from '@/components/ui/name-tag';
import { cn } from '@/lib/utils';

export interface TileViewProps {
  name: string;
  /** The live video, when the camera is on. Without it the purple placeholder shows. */
  video: ReactNode;
  micMuted: boolean;
  speaking: boolean;
  /** Your own connection dropped and LiveKit is trying to get it back. */
  reconnecting: boolean;
  /** Shown only when the connection is poor, so the usual view stays clean. */
  poorConnection: boolean;
  /** Smaller placeholder, for the side strip where tiles are about 100px tall. */
  compact?: boolean;
}

/**
 * One person in the grid (DESIGN.md 5.4). Camera off is the purple gradient with a centred
 * microphone icon. Never glass: video tiles are not on the glass list.
 */
export function TileView({
  name,
  video,
  micMuted,
  speaking,
  reconnecting,
  poorConnection,
  compact = false,
}: TileViewProps) {
  const MicIcon = micMuted ? MicOff : Mic;

  return (
    <div
      data-speaking={speaking}
      className={cn(
        'relative aspect-video overflow-hidden rounded-tile border border-white/50 bg-[image:var(--grad-tile-off)] shadow-tile',
        speaking && 'outline-2 outline-purple-400 [box-shadow:0_0_18px_var(--purple-400)]',
      )}
    >
      {video ? (
        <div className="size-full">{video}</div>
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          <span
            className={cn(
              'grid place-items-center rounded-full border-2 border-white bg-white/15 text-white',
              compact ? 'size-10' : 'size-16',
              speaking && 'animate-pulse ring-4 ring-white/40',
            )}
          >
            <MicIcon className={compact ? 'size-5' : 'size-7'} aria-hidden="true" />
          </span>
          <span className="sr-only">Camera off</span>
        </div>
      )}

      <NameTag name={name} micMuted={micMuted} />

      {poorConnection && (
        <span
          role="img"
          aria-label="Poor connection"
          className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-full bg-name-tag text-white"
        >
          <SignalLow className="size-4" aria-hidden="true" />
        </span>
      )}

      {reconnecting && (
        <div className="absolute inset-0 grid place-items-center bg-purple-900/50 text-white">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            Reconnecting...
          </span>
        </div>
      )}
    </div>
  );
}
