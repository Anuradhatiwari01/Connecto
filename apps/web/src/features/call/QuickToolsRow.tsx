'use client';

import { FileText, Monitor, NotebookPen, Target, Wrench, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const base =
  'flex min-h-[90px] min-w-32 flex-1 flex-col items-center justify-center gap-1 rounded-2xl border border-glass-border px-3 py-3 text-base font-medium transition-[transform,background-color] duration-150';

/** A tool whose panel has not been built yet. It stays focusable, and the reason is part of its name. */
function UnavailableTile({ label, Icon }: { label: string; Icon: LucideIcon }) {
  return (
    <li className="flex">
      <button
        type="button"
        aria-disabled="true"
        className={cn(base, 'cursor-not-allowed bg-purple-200/60 text-purple-800')}
      >
        <Icon className="size-6 text-purple-700" aria-hidden="true" />
        {label} <span className="text-sm font-normal text-ink">Coming soon</span>
      </button>
    </li>
  );
}

/**
 * The five tools under the video (DESIGN.md 5.6). Only Share screen does something yet; the
 * others say why not, and each opens its panel in the side sheet when its feature lands. On a
 * narrow screen the row scrolls sideways.
 */
export function QuickToolsRow({
  sharing,
  onToggleShare,
}: {
  sharing: boolean;
  onToggleShare: () => void;
}) {
  return (
    <section aria-label="Quick tools">
      <ul className="flex gap-4 overflow-x-auto pb-1">
        <UnavailableTile label="Note pad" Icon={NotebookPen} />
        <li className="flex flex-1">
          <button
            type="button"
            aria-pressed={sharing}
            onClick={onToggleShare}
            className={cn(
              base,
              'hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
              sharing
                ? 'bg-[image:var(--grad-nav-active)] text-white'
                : 'bg-purple-200/60 text-purple-800 hover:bg-purple-200',
            )}
          >
            <Monitor
              className={cn('size-6', sharing ? 'text-white' : 'text-purple-700')}
              aria-hidden="true"
            />
            {sharing ? 'Stop sharing' : 'Share screen'}
          </button>
        </li>
        <UnavailableTile label="Transcriptions" Icon={FileText} />
        <UnavailableTile label="Goal tracker" Icon={Target} />
        <UnavailableTile label="Tools" Icon={Wrench} />
      </ul>
    </section>
  );
}
