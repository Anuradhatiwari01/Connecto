'use client';

import { useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { clampPage, gridColumns, pageCount, pageSizeFor, slicePage } from './grid-layout';
import { useNarrowScreen } from './use-narrow-screen';

const COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' } as const;
/** Fewer people get smaller tiles, so one 16:9 tile does not fill a wide screen and push the controls away. */
const MAX_WIDTH = { 1: 'max-w-2xl', 2: 'max-w-4xl', 3: '' } as const;

/** The 3 x 2 video grid, six to a page, with dots to move between pages (DESIGN.md 5.4). */
export function PagedGrid({
  tiles,
  dimmed,
}: {
  /** One entry per person, with a key. Order is kept, so tiles do not jump around. */
  tiles: { key: string; node: ReactNode }[];
  /** Your connection dropped: the whole grid dims. */
  dimmed: boolean;
}) {
  const narrow = useNarrowScreen();
  const size = pageSizeFor(narrow);
  const [requested, setRequested] = useState(0);
  // Derived, not stored: people leaving or a narrower window can shrink the page count.
  const page = clampPage(requested, tiles.length, size);
  const pages = pageCount(tiles.length, size);
  const visible = slicePage(tiles, page, size);

  return (
    <div className="space-y-3">
      <ul
        aria-label="Participants"
        className={cn(
          'mx-auto grid gap-2 transition-opacity motion-reduce:transition-none',
          COLUMNS[gridColumns(visible.length, narrow)],
          MAX_WIDTH[gridColumns(visible.length, narrow)],
          dimmed && 'opacity-70',
        )}
      >
        {visible.map((tile) => (
          <li key={tile.key}>{tile.node}</li>
        ))}
      </ul>

      {pages > 1 && (
        <nav aria-label="Video pages" className="flex items-center justify-center gap-1">
          {Array.from({ length: pages }, (_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Page ${index + 1} of ${pages}`}
              aria-current={index === page ? 'page' : undefined}
              onClick={() => setRequested(index)}
              // The dot is small to look at but the tap target is 44px, as touch needs.
              className="group grid size-11 place-items-center rounded-full"
            >
              <span
                className={cn(
                  'size-2.5 rounded-full transition-colors',
                  index === page ? 'bg-purple-600' : 'bg-purple-200 group-hover:bg-purple-400',
                )}
              />
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
