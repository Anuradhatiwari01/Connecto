'use client';

import { useMutation } from '@tanstack/react-query';

import { api } from '@/features/auth/api';

export type HostAction = 'mute' | 'request-camera-off' | 'remove';

/**
 * The host's actions on one person in the call. The media server does the work, and the room shows
 * the result (a muted microphone, someone leaving), so nothing is cached here. `identity` is the
 * person's LiveKit identity.
 */
export function useHostControls(meetingId: string) {
  return useMutation({
    mutationFn: ({ identity, action }: { identity: string; action: HostAction }) =>
      api.post<void>(
        `/meetings/${meetingId}/participants/${encodeURIComponent(identity)}/${action}`,
      ),
  });
}
