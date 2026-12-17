import { MonitorUp } from 'lucide-react';
import type { ReactNode } from 'react';

import { NameTag } from '@/components/ui/name-tag';
import { secondaryButton } from '@/components/ui/button-styles';
import { cn } from '@/lib/utils';
import type { ShareInfo } from './share-layout';
import { shareLabel } from './share-layout';

/**
 * The call while someone shares (DESIGN.md 7): the shared screen is the main view and everyone
 * moves to a side strip. On a wide screen the strip is a column beside the stage and scrolls
 * inside the stage's height; below that it is a row under the stage that scrolls sideways.
 */
export function ShareLayout({
  stage,
  chooser,
  strip,
  dimmed,
}: {
  stage: ReactNode;
  /** Only when more than one person shares. */
  chooser: ReactNode;
  strip: { key: string; node: ReactNode }[];
  /** Your connection dropped: the whole view dims. */
  dimmed: boolean;
}) {
  return (
    <div
      className={cn(
        'grid gap-2 transition-opacity motion-reduce:transition-none lg:grid-cols-[minmax(0,1fr)_14rem]',
        dimmed && 'opacity-70',
      )}
    >
      <div className="min-w-0 space-y-2">
        {chooser}
        {stage}
      </div>
      {/* The list is positioned inside this box on wide screens, so the strip never makes the row taller than the stage. */}
      <div className="relative min-w-0">
        <ul
          aria-label="Participants"
          // Scrollable, so it must take focus for keyboard users to be able to scroll it.
          tabIndex={0}
          className="flex gap-2 overflow-x-auto pb-1 lg:absolute lg:inset-0 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:pb-0"
        >
          {strip.map((tile) => (
            <li key={tile.key} className="w-44 shrink-0 lg:w-full">
              {tile.node}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The large view. Your own share is not played back to you, which would show a mirror of a mirror. */
export function ShareStageView({
  share,
  video,
  onStop,
}: {
  share: ShareInfo;
  video: ReactNode;
  onStop: () => void;
}) {
  return (
    <div
      aria-label={shareLabel(share)}
      role="group"
      className="relative aspect-video overflow-hidden rounded-tile border border-white/50 bg-purple-900 shadow-tile"
    >
      {share.isLocal ? (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-4 text-center text-white">
          <MonitorUp className="size-10" aria-hidden="true" />
          <p className="text-lg font-semibold">You are sharing your screen</p>
          <button type="button" onClick={onStop} className={secondaryButton}>
            Stop sharing
          </button>
        </div>
      ) : (
        <>
          {video}
          <NameTag name={shareLabel(share)} micMuted={false} solid />
        </>
      )}
    </div>
  );
}

/** Picks between several shares at once. Hidden when there is only one. */
export function ShareChooser({
  shares,
  selectedId,
  onSelect,
}: {
  shares: readonly ShareInfo[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  if (shares.length < 2) return null;
  return (
    <div role="group" aria-label="Shared screens" className="flex flex-wrap gap-2">
      {shares.map((share) => (
        <button
          key={share.id}
          type="button"
          aria-pressed={share.id === selectedId}
          onClick={() => onSelect(share.id)}
          className={cn(
            'min-h-11 rounded-pill px-4 text-sm font-semibold transition-colors',
            share.id === selectedId
              ? 'bg-purple-600 text-white'
              : 'bg-purple-100 text-purple-800 hover:bg-purple-200',
          )}
        >
          {shareLabel(share)}
        </button>
      ))}
    </div>
  );
}
