'use client';

import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

import { memberChatToken, useChatTransport } from './transport';
import type { Ack, ChatMessage } from './types';

/**
 * - connecting: the first connection is being made
 * - live: joined the meeting's room; new messages arrive as they are sent
 * - reconnecting: the connection dropped, or was refused, and is being re-made
 * - unavailable: connected, but the server will not let this person into the room
 */
export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'unavailable';

/** Waits between manual reconnects, for the cases the Socket.IO client does not retry by itself. */
const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Where the Socket.IO server is. The browser connects to it directly (Next cannot proxy a
 * WebSocket upgrade), and the API allows only the web app's own origin.
 */
export function realtimeUrl(): string {
  return process.env.NEXT_PUBLIC_REALTIME_URL ?? 'http://localhost:4000';
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as Partial<ChatMessage>;
  return (
    typeof message.id === 'string' &&
    typeof message.meetingId === 'string' &&
    typeof message.text === 'string' &&
    typeof message.createdAt === 'string' &&
    typeof message.sender?.id === 'string' &&
    typeof message.sender.name === 'string'
  );
}

/**
 * Keeps a Socket.IO connection to the meeting's chat room while mounted.
 *
 * Every time the room is (re)joined, `onJoined` runs so the caller can reload the history: any
 * message sent while the connection was down is then picked up, and merging by id keeps it from
 * appearing twice. A failure here only changes the returned status. It never throws into the call.
 */
export function useChatSocket({
  meetingId,
  onMessage,
  onJoined,
}: {
  meetingId: string;
  onMessage: (message: ChatMessage) => void;
  onJoined: () => void;
}): LiveStatus {
  const getToken = useChatTransport()?.getToken ?? memberChatToken;
  const [status, setStatus] = useState<LiveStatus>('connecting');
  // The latest callbacks, read when an event arrives, so a new function does not reconnect.
  const handlers = useRef({ onMessage, onJoined });
  useEffect(() => {
    handlers.current = { onMessage, onJoined };
  });

  useEffect(() => {
    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let freshToken = false;

    const socket = io(realtimeUrl(), {
      path: '/ws',
      // Socket.IO would start with long polling. WebSocket only, as ADR-014 advises.
      transports: ['websocket'],
      // A function, so every (re)connection asks for a token that is still valid.
      auth: (send) => {
        const forceRefresh = freshToken;
        freshToken = false;
        getToken({ forceRefresh }).then(
          (token) => send({ token }),
          // No token: the server refuses, and the status shows it. REST calls handle sign-in.
          () => send({}),
        );
      },
    });

    // The client retries lost connections itself. It does not retry when the server closed the
    // connection (the token ran out) or refused it, so those are retried here, slowly.
    const retryLater = () => {
      if (stopped || retryTimer) return;
      const delay = RETRY_DELAYS_MS[Math.min(attempts, RETRY_DELAYS_MS.length - 1)]!;
      attempts += 1;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (!stopped) socket.connect();
      }, delay);
    };

    socket.on('connect', () => {
      socket.emit('meeting.join', { meetingId }, (ack: Ack<{ meetingId: string }>) => {
        if (stopped) return;
        if (ack?.ok) {
          attempts = 0;
          setStatus('live');
          handlers.current.onJoined();
        } else {
          setStatus('unavailable');
        }
      });
    });

    socket.on('chat.message', (message: unknown) => {
      if (isChatMessage(message) && message.meetingId === meetingId) {
        handlers.current.onMessage(message);
      }
    });

    socket.on('auth.expired', () => {
      freshToken = true;
    });

    socket.on('disconnect', (reason) => {
      if (stopped) return;
      setStatus('reconnecting');
      if (reason === 'io server disconnect') retryLater();
    });

    socket.on('connect_error', (error) => {
      if (stopped) return;
      setStatus('reconnecting');
      if (!socket.active) {
        if (error.message === 'unauthorized') freshToken = true;
        retryLater();
      }
    });

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [meetingId, getToken]);

  return status;
}
