/** DESIGN.md 5.4: 3 columns by 2 rows. Below 768px it is 2 by 2 (section 11). */
export const PAGE_SIZE_WIDE = 6;
export const PAGE_SIZE_NARROW = 4;

export function pageSizeFor(narrow: boolean): number {
  return narrow ? PAGE_SIZE_NARROW : PAGE_SIZE_WIDE;
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/** Keeps a page number valid when people leave or the window is resized. Pages count from 0. */
export function clampPage(page: number, total: number, size: number): number {
  return Math.min(Math.max(0, page), pageCount(total, size) - 1);
}

export function slicePage<T>(items: readonly T[], page: number, size: number): T[] {
  const start = clampPage(page, items.length, size) * size;
  return items.slice(start, start + size);
}

/**
 * Columns for the tiles on one page. Fewer people get bigger tiles instead of a few small ones in
 * a mostly empty 3 x 2 grid.
 */
export function gridColumns(tilesOnPage: number, narrow: boolean): 1 | 2 | 3 {
  if (tilesOnPage <= 1) return 1;
  if (narrow || tilesOnPage === 2 || tilesOnPage === 4) return 2;
  return 3;
}

/** Your own tile first, then everyone else in the order they were given, so tiles never jump. */
export function localFirst<T>(items: readonly T[], isLocal: (item: T) => boolean): T[] {
  return [...items.filter(isLocal), ...items.filter((item) => !isLocal(item))];
}
