import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { api } from '@/features/auth/api';
import type { Meeting } from '@/features/meetings';
import { MEETINGS_KEY } from '@/lib/query-keys';

const PAGE_SIZE = 50;
/** A guard against a runaway loop: 300 consultations in one month view is far past real use. */
const MAX_PAGES = 6;

interface Page {
  items: Meeting[];
  nextCursor: string | null;
}

/**
 * Every meeting that starts between two moments, soonest first. The API pages its answer, and a
 * calendar needs the whole range at once, so the pages are followed here. The key sits under the
 * meetings key, so creating, editing or cancelling a meeting refreshes the calendar too.
 */
export function useMeetingsInRange(from: string, to: string) {
  return useQuery({
    queryKey: [...MEETINGS_KEY, 'range', from, to],
    queryFn: async ({ signal }) => {
      const items: Meeting[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const params = new URLSearchParams({ from, to, limit: String(PAGE_SIZE) });
        if (cursor) params.set('cursor', cursor);
        const result: Page = await api.get<Page>(`/meetings?${params.toString()}`, { signal });
        items.push(...result.items);
        if (!result.nextCursor) break;
        cursor = result.nextCursor;
      }
      return items;
    },
    // Show the previous period while the next one loads, so paging does not flash empty.
    placeholderData: keepPreviousData,
  });
}
