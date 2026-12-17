import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/features/auth/api';
import type { CreateMeetingBody, JoinCheck, JoinResponse, Meeting, MeetingList } from './types';

export const MEETINGS_KEY = ['meetings'] as const;
export const UPCOMING_KEY = [...MEETINGS_KEY, 'upcoming'] as const;
const PAGE_SIZE = 20;

/** Meetings the person hosts or is invited to that have not finished, soonest first. */
export function useUpcomingMeetings() {
  return useInfiniteQuery({
    queryKey: UPCOMING_KEY,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ when: 'upcoming', limit: String(PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      return api.get<MeetingList>(`/meetings?${params.toString()}`, { signal });
    },
    getNextPageParam: (last) => last.nextCursor,
  });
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
export function useMeetingDetails(meetingId: string) {
  return useQuery({
    queryKey: [...MEETINGS_KEY, 'detail', meetingId],
    queryFn: ({ signal }) => api.get<Meeting>(`/meetings/${meetingId}`, { signal }),
    retry: false,
    staleTime: 60_000,
  });
}
