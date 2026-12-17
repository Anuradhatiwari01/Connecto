'use client';

import { Mic, MicOff } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

/**
 * Your own video. With the camera off it shows the purple gradient tile with a centred microphone
 * icon and a name tag at the bottom left, like every tile in the call. Never glass: video tiles
 * are not on DESIGN.md's glass list.
 */
export function PreviewTile({
  stream,
  name,
  micMuted,
}: {
  stream: MediaStream | null;
  name?: string;
  micMuted: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const showVideo = stream !== null;

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  const MicIcon = micMuted ? MicOff : Mic;

  return (
    <div className="relative aspect-video overflow-hidden rounded-tile border border-white/50 bg-[image:var(--grad-tile-off)] shadow-tile">
      {/* muted: you should not hear yourself. playsInline: phones would otherwise open it full screen. */}
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        aria-label="Your camera preview"
        className={cn('size-full -scale-x-100 object-cover', !showVideo && 'invisible')}
      />
      {!showVideo && (
        <div className="absolute inset-0 grid place-items-center">
          <span className="grid size-16 place-items-center rounded-full bg-white/25 text-white">
            <MicIcon className="size-8" aria-hidden="true" />
          </span>
          <span className="sr-only">Your camera is off</span>
        </div>
      )}
      <div className="absolute bottom-2.5 left-2.5 flex max-w-[calc(100%-1.25rem)] items-center gap-1.5 rounded-lg bg-name-tag px-2.5 py-1 text-sm font-semibold text-white">
        {micMuted && <MicOff className="size-4 shrink-0" aria-hidden="true" />}
        <span className="truncate">{name ?? 'You'}</span>
        {micMuted && <span className="sr-only">, microphone off</span>}
      </div>
    </div>
  );
}
