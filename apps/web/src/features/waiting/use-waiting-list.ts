'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { api } from '@/features/auth/api';
import { getAccessToken } from '@/features/auth/token';
import { MEETINGS_KEY } from '@/lib/query-keys';
import { openSocket } from '@/lib/realtime/open-socket';
import type { WaitingEntry, WaitingList } from './types';

const waitingKey = (meetingId: string) => [...MEETINGS_KEY, 'waiting', meetingId] as const;

const byWaitingSince = (a: WaitingEntry, b: WaitingEntry) =>
  a.waitingSince.localeCompare(b.waitingSince);

/**
 * The people waiting at the door of a meeting, for its host. The list is fetched once and then
 * kept up to date from the realtime connection. After a reconnect it is fetched again, so
 * nothing that happened in between is missed. Failures leave the list as it was: this is an
 * optional part of the call and must never get in its way.
 */
export function useWaitingList(meetingId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const key = useMemo(() => waitingKey(meetingId), [meetingId]);

  const list = useQuery({
    queryKey: key,
    enabled,
    queryFn: ({ signal }) => api.get<WaitingList>(`/meetings/${meetingId}/waiting`, { signal }),
    retry: false,
  });

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: key });
    const { socket, close } = openSocket(getAccessToken, {
      onConnect: () => socket.emit('waiting.watch', { meetingId }, refresh),
    });
    socket.on('waiting.joined', (entry: WaitingEntry & { meetingId?: string }) => {
      if (entry?.meetingId !== meetingId) return;
      queryClient.setQueryData<WaitingList>(key, (old) =>
        old && !old.items.some((e) => e.participantId === entry.participantId)
          ? {
              items: [
                ...old.items,
                {
                  participantId: entry.participantId,
                  name: entry.name,
                  guest: entry.guest,
                  waitingSince: entry.waitingSince,
                },
              ].sort(byWaitingSince),
            }
          : old,
      );
    });
    socket.on('waiting.left', (entry: { meetingId?: string; participantId?: string }) => {
      if (entry?.meetingId !== meetingId) return;
      queryClient.setQueryData<WaitingList>(key, (old) =>
        old ? { items: old.items.filter((e) => e.participantId !== entry.participantId) } : old,
      );
    });
    return close;
  }, [enabled, meetingId, key, queryClient]);

  const decide = useMutation({
    mutationFn: ({ participantId, verb }: { participantId: string; verb: 'admit' | 'deny' }) =>
      api.post<void>(`/meetings/${meetingId}/waiting/${participantId}/${verb}`),
    // Also after a failure: a 404 or 409 means the list on screen is out of date.
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  return { entries: list.data?.items ?? [], decide };
}
