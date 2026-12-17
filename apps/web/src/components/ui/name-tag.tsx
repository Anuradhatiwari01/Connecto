import { MicOff } from 'lucide-react';

/**
 * The name on a video tile (DESIGN.md 5.4): bottom left, dark and translucent so white text reads
 * over any video. The parent tile must be `relative`.
 */
export function NameTag({ name, micMuted }: { name: string; micMuted: boolean }) {
  return (
    <div className="absolute bottom-2.5 left-2.5 flex max-w-[calc(100%-1.25rem)] items-center gap-1.5 rounded-lg bg-name-tag px-2.5 py-1 text-sm font-semibold text-white">
      {micMuted && <MicOff className="size-4 shrink-0" aria-hidden="true" />}
      <span className="truncate">{name}</span>
      {micMuted && <span className="sr-only">, microphone off</span>}
    </div>
  );
}
