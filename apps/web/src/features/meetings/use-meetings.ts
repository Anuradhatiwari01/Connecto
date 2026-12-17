import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/features/auth/api';
import { MEETINGS_KEY } from '@/lib/query-keys';
import type {
  CreateMeetingBody,
  JoinCheck,
  JoinResponse,
  JoinWaiting,
  Meeting,
  MeetingList,
  UpdateMeetingBody,
} from './types';

export const UPCOMING_KEY = [...MEETINGS_KEY, 'upcoming'] as const;
export const PAST_KEY = [...MEETINGS_KEY, 'past'] as const;
const PAGE_SIZE = 20;

export const meetingDetailKey = (meetingId: string) =>
  [...MEETINGS_KEY, 'detail', meetingId] as const;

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
 * Changes a meeting that has not started. Every meetings list and the detail are refetched, so the
 * change shows without a reload, and the answer is put straight into the detail cache.
 */
export function useUpdateMeeting(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeetingBody) => api.patch<Meeting>(`/meetings/${meetingId}`, body),
    onSuccess: (meeting) => queryClient.setQueryData(meetingDetailKey(meetingId), meeting),
    // Also after a refusal: a 409 means the list on screen is out of date.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: MEETINGS_KEY });
    },
  });
}

/** Cancels a meeting that has not started. It leaves Upcoming and shows as Cancelled in History. */
export function useCancelMeeting(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Meeting>(`/meetings/${meetingId}/cancel`),
    onSuccess: (meeting) => queryClient.setQueryData(meetingDetailKey(meetingId), meeting),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: MEETINGS_KEY });
    },
  });
}

/**
 * Asks the API whether this person may join. It checks the invitation and the time and answers
 * either with a short-lived room token or, when the host has a waiting room, "waiting". The token
 * is dropped here: it is not kept for later. Asking while waiting keeps the person on the list.
 */
export async function checkJoin(code: string, signal?: AbortSignal): Promise<JoinCheck> {
  const response = await api.post<JoinResponse | JoinWaiting>(
    `/meetings/${encodeURIComponent(code)}/join`,
    {},
    { signal },
  );
  if (response.status === 'waiting') return { status: 'waiting', meetingId: response.meetingId };
  return { status: 'admitted', meetingId: response.meetingId, role: response.role };
}

/** The check, run when the page opens, so a refusal is explained before anyone is asked for a camera. */
export function useJoinCheck(code: string, enabled: boolean) {
  return useQuery({
    queryKey: ['join', code],
    enabled,
    queryFn: ({ signal }) => checkJoin(code, signal),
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
    mutationFn: () =>
      api.post<JoinResponse | JoinWaiting>(`/meetings/${encodeURIComponent(code)}/join`, {}),
  });
}

/** The meeting's details, for its title. Pre-join works without it, so a failure is not shown. */
export function useMeetingDetails(meetingId: string, enabled = true) {
  return useQuery({
    queryKey: meetingDetailKey(meetingId),
    enabled,
    queryFn: ({ signal }) => api.get<Meeting>(`/meetings/${meetingId}`, { signal }),
    retry: false,
    staleTime: 60_000,
  });
}
