import { MicOff } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * The name on a video tile (DESIGN.md 5.4): bottom left, dark and translucent so white text reads
 * over any video. The parent tile must be `relative`.
 */
export function NameTag({
  name,
  micMuted,
  solid = false,
}: {
  name: string;
  micMuted: boolean;
  /** Opaque, for the bright content of a shared screen where the translucent tag would wash out. */
  solid?: boolean;
}) {
  return (
    <div
      className={cn(
        'absolute bottom-2.5 left-2.5 flex max-w-[calc(100%-1.25rem)] items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold text-white',
        solid ? 'bg-purple-900' : 'bg-name-tag',
      )}
    >
      {micMuted && <MicOff className="size-4 shrink-0" aria-hidden="true" />}
      <span className="truncate">{name}</span>
      {micMuted && <span className="sr-only">, microphone off</span>}
    </div>
  );
}
