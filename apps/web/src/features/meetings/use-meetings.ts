import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/features/auth/api';
import { MEETINGS_KEY } from '@/lib/query-keys';
import type { CreateMeetingBody, JoinCheck, JoinResponse, Meeting, MeetingList } from './types';

export const UPCOMING_KEY = [...MEETINGS_KEY, 'upcoming'] as const;
export const PAST_KEY = [...MEETINGS_KEY, 'past'] as const;
const PAGE_SIZE = 20;

function useMeetingPages(when: 'upcoming' | 'past', queryKey: readonly string[]) {
  return useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ when, limit: String(PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      return api.get<MeetingList>(`/meetings?${params.toString()}`, { signal });
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** Meetings the person hosts or is invited to that have not finished, soonest first. */
export function useUpcomingMeetings() {
  return useMeetingPages('upcoming', UPCOMING_KEY);
}

/** Meetings the person hosted or was invited to that are over, latest first. */
export function usePastMeetings() {
  return useMeetingPages('past', PAST_KEY);
}

export function useCreateMeeting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMeetingBody) => api.post<Meeting>('/meetings', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MEETINGS_KEY }),
  });
}

/**
 * Asks the API whether this person may join. It is a POST, but it only reads: it checks the
 * invitation and the time and answers with a short-lived room token. This page does not use the
 * token and does not keep it; connecting to the room comes in a later step.
 */
export function useJoinCheck(code: string, enabled: boolean) {
  return useQuery({
    queryKey: ['join', code],
    enabled,
    queryFn: async ({ signal }): Promise<JoinCheck> => {
      const { meetingId, role } = await api.post<JoinCheck>(
        `/meetings/${encodeURIComponent(code)}/join`,
        {},
        { signal },
      );
      return { meetingId, role };
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

/**
 * Joins for real: the answer carries a room token. Tokens last only minutes, so this runs when the
 * person presses Join, not when the pre-join screen opens.
 */
export function useJoinMeeting(code: string) {
  return useMutation({
    mutationFn: () => api.post<JoinResponse>(`/meetings/${encodeURIComponent(code)}/join`, {}),
  });
}

/** The meeting's details, for its title. Pre-join works without it, so a failure is not shown. */
export function useMeetingDetails(meetingId: string, enabled = true) {
  return useQuery({
    queryKey: [...MEETINGS_KEY, 'detail', meetingId],
    enabled,
    queryFn: ({ signal }) => api.get<Meeting>(`/meetings/${meetingId}`, { signal }),
    retry: false,
    staleTime: 60_000,
  });
}
