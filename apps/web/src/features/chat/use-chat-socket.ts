'use client';

import { useEffect, useRef, useState } from 'react';

import { openSocket } from '@/lib/realtime/open-socket';
import { memberChatToken, useChatTransport } from './transport';
import type { Ack, ChatMessage } from './types';

/**
 * - connecting: the first connection is being made
 * - live: joined the meeting's room; new messages arrive as they are sent
 * - reconnecting: the connection dropped, or was refused, and is being re-made
 * - unavailable: connected, but the server will not let this person into the room
 */
export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'unavailable';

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

    const { socket, close } = openSocket(getToken, {
      onConnect: () => {
        socket.emit('meeting.join', { meetingId }, (ack: Ack<{ meetingId: string }>) => {
          if (stopped) return;
          if (ack?.ok) {
            setStatus('live');
            handlers.current.onJoined();
          } else {
            setStatus('unavailable');
          }
        });
      },
      onLost: () => setStatus('reconnecting'),
    });

    socket.on('chat.message', (message: unknown) => {
      if (isChatMessage(message) && message.meetingId === meetingId) {
        handlers.current.onMessage(message);
      }
    });

    return () => {
      stopped = true;
      close();
    };
  }, [meetingId, getToken]);

  return status;
}
