import { describe, expect, it } from 'vitest';

import {
  clampPage,
  gridColumns,
  localFirst,
  pageCount,
  pageSizeFor,
  slicePage,
} from './grid-layout';

describe('paging', () => {
  it('shows six tiles per page, four on a narrow screen', () => {
    expect(pageSizeFor(false)).toBe(6);
    expect(pageSizeFor(true)).toBe(4);
  });

  it('counts pages, always at least one', () => {
    expect(pageCount(0, 6)).toBe(1);
    expect(pageCount(1, 6)).toBe(1);
    expect(pageCount(6, 6)).toBe(1);
    expect(pageCount(7, 6)).toBe(2);
    expect(pageCount(13, 6)).toBe(3);
  });

  it('keeps the page in range when people leave or the screen narrows', () => {
    expect(clampPage(2, 13, 6)).toBe(2);
    expect(clampPage(2, 7, 6)).toBe(1);
    expect(clampPage(5, 0, 6)).toBe(0);
    expect(clampPage(-1, 13, 6)).toBe(0);
  });

  it('slices the right tiles for a page, and the last page may be short', () => {
    const people = Array.from({ length: 8 }, (_, i) => i + 1);
    expect(slicePage(people, 0, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(slicePage(people, 1, 6)).toEqual([7, 8]);
    expect(slicePage(people, 9, 6)).toEqual([7, 8]);
    expect(slicePage([], 0, 6)).toEqual([]);
  });
});

describe('gridColumns', () => {
  it.each([
    [1, false, 1],
    [2, false, 2],
    [3, false, 3],
    [4, false, 2],
    [5, false, 3],
    [6, false, 3],
    [1, true, 1],
    [2, true, 2],
    [4, true, 2],
  ] as const)('%i tiles, narrow=%s -> %i columns', (count, narrow, columns) => {
    expect(gridColumns(count, narrow)).toBe(columns);
  });
});

describe('localFirst', () => {
  it('puts you first and keeps everyone else in order', () => {
    const items = [
      { id: 'a', local: false },
      { id: 'me', local: true },
      { id: 'b', local: false },
    ];
    expect(localFirst(items, (i) => i.local).map((i) => i.id)).toEqual(['me', 'a', 'b']);
  });

  it('does not change the input', () => {
    const items = [{ local: false }, { local: true }];
    localFirst(items, (i) => i.local);
    expect(items[0]!.local).toBe(false);
  });
});
