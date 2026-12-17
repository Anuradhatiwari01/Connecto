'use client';

import { createContext, useContext, type ReactNode } from 'react';

import { api } from '@/features/auth/api';
import { getAccessToken } from '@/features/auth/token';

/** The two calls chat makes to the API. Shaped like the app's API client, so either can fill it. */
export interface ChatApi {
  get<T>(path: string, options?: { signal?: AbortSignal }): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
}

/**
 * How chat reaches the API and the realtime server, and who is chatting. Chat is for members by
 * default, using the signed-in session. A guest (ADR-016) has no session, only a credential that
 * opens this one meeting's chat, so the guest page supplies this to make chat use it instead.
 */
export interface ChatTransport {
  api: ChatApi;
  /** A token for the realtime handshake. */
  getToken(options?: { forceRefresh?: boolean }): Promise<string>;
  /** The id this person's own messages carry, so they show as "You". */
  selfId: string;
  timeZone?: string;
}

const ChatTransportContext = createContext<ChatTransport | null>(null);

export function ChatTransportProvider({
  transport,
  children,
}: {
  transport: ChatTransport;
  children: ReactNode;
}) {
  return (
    <ChatTransportContext.Provider value={transport}>{children}</ChatTransportContext.Provider>
  );
}

/** The supplied transport, or null for a member, who uses the signed-in session. */
export function useChatTransport(): ChatTransport | null {
  return useContext(ChatTransportContext);
}

/** What a member uses. */
export const memberChatApi: ChatApi = api;
export const memberChatToken = getAccessToken;
