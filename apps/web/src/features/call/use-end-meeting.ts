'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api } from '@/features/auth/api';
import { MEETINGS_KEY } from '@/lib/query-keys';

/** Host only. The API closes the room, which disconnects everyone, then records the meeting as ended. */
export function useEndMeeting(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/meetings/${encodeURIComponent(meetingId)}/end`, {}),
    // The home list must stop showing it as upcoming.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MEETINGS_KEY }),
  });
}
