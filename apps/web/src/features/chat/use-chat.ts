'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { mergeMessages } from './messages';
import { type ChatApi, memberChatApi, useChatTransport } from './transport';
import type { ChatMessage, MessageList } from './types';
import { type LiveStatus, useChatSocket } from './use-chat-socket';

const PAGE_SIZE = 100;
/** A stop for a runaway loop. 50 pages of 100 is far more chat than a consultation holds. */
const MAX_PAGES = 50;

export const chatKey = (meetingId: string) => ['chat', meetingId, 'messages'] as const;

/** The whole history, oldest first. The API serves it in pages. */
async function fetchHistory(
  api: ChatApi,
  meetingId: string,
  signal: AbortSignal,
): Promise<ChatMessage[]> {
  const base = `/meetings/${encodeURIComponent(meetingId)}/messages`;
  let all: ChatMessage[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cursor) params.set('cursor', cursor);
    const result: MessageList = await api.get<MessageList>(`${base}?${params.toString()}`, {
      signal,
    });
    all = all.concat(result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return all;
}

/**
 * The saved messages of a meeting, oldest first, for reading after the fact. It has a key of its
 * own and keeps nothing once it is closed. The in-call chat's cache is not a copy to read from: a
 * message sent or received live is held by the panel, not written to that cache, so reading it
 * back after the call (inside the app's 30 second freshness window) would miss them.
 */
export function useSavedChatHistory(meetingId: string) {
  const api = useChatTransport()?.api ?? memberChatApi;
  return useQuery({
    queryKey: ['chat', meetingId, 'saved'] as const,
    queryFn: ({ signal }) => fetchHistory(api, meetingId, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export interface Chat {
  /** Oldest first, one copy of each message. */
  messages: ChatMessage[];
  /** The history is loading for the first time. */
  loading: boolean;
  /** The history could not be loaded. */
  failed: boolean;
  retry: () => void;
  live: LiveStatus;
  send: ReturnType<typeof useSendMessage>;
}

function useSendMessage(api: ChatApi, meetingId: string, add: (message: ChatMessage) => void) {
  return useMutation({
    mutationFn: (text: string) =>
      api.post<ChatMessage>(`/meetings/${encodeURIComponent(meetingId)}/messages`, { text }),
    // The live broadcast delivers the same message too, in either order. Merging by id keeps one.
    onSuccess: add,
  });
}

/**
 * A meeting's chat: the saved history, messages arriving live, and sending.
 *
 * Messages that arrive live or that you send are kept apart from the loaded history and merged on
 * the way out. A history reload (after a reconnect) then cannot drop a message that arrived while
 * it was in flight, and a message never shows twice.
 */
export function useChat(meetingId: string): Chat {
  const queryClient = useQueryClient();
  const api = useChatTransport()?.api ?? memberChatApi;
  const [extra, setExtra] = useState<ChatMessage[]>([]);

  const history = useQuery({
    queryKey: chatKey(meetingId),
    queryFn: ({ signal }) => fetchHistory(api, meetingId, signal),
    refetchOnWindowFocus: false,
  });

  const add = useCallback(
    (message: ChatMessage) => setExtra((current) => mergeMessages(current, [message])),
    [],
  );
  const reload = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: chatKey(meetingId) }),
    [queryClient, meetingId],
  );

  const live = useChatSocket({ meetingId, onMessage: add, onJoined: reload });
  const send = useSendMessage(api, meetingId, add);

  const messages = useMemo(() => mergeMessages(history.data ?? [], extra), [history.data, extra]);

  return {
    messages,
    loading: history.isPending,
    failed: history.isError && history.data === undefined,
    retry: () => void history.refetch(),
    live,
    send,
  };
}
