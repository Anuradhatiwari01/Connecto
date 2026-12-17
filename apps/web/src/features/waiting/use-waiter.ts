'use client';

import { useEffect, useRef, useState } from 'react';

import { openSocket, type TokenGetter } from '@/lib/realtime/open-socket';
import type { WaitingCheck } from './types';

/**
 * - connecting: the connection is being made
 * - waiting: on the host's list; the answer will arrive here
 * - reconnecting: the connection dropped. The server keeps the place for a short while
 */
export type WaiterStatus = 'connecting' | 'waiting' | 'reconnecting';

interface EnterAck {
  ok: boolean;
  data?: { status: 'waiting' | 'admitted' | 'denied' };
}

interface WaiterHandlers {
  /** Asks to join again. Used when the server no longer has this person on the list. */
  rejoin: () => Promise<WaitingCheck>;
  onAdmitted: () => void;
  onDenied: () => void;
  /** Rejoining failed: the meeting ended, the connection is down, and so on. */
  onProblem: (error: unknown) => void;
}

/**
 * Waits for the host's answer over the realtime connection while mounted. Every (re)connection
 * asks again, so an answer given while the connection was down is picked up, and a drop that
 * heals quickly keeps the place in line. `leave` takes this person off the host's list.
 */
export function useWaiter({
  meetingId,
  getToken,
  ...handlers
}: { meetingId: string; getToken: TokenGetter } & WaiterHandlers): {
  status: WaiterStatus;
  leave: () => void;
} {
  const [status, setStatus] = useState<WaiterStatus>('connecting');
  // The latest callbacks, read when an event arrives, so a new function does not reconnect.
  const latest = useRef<WaiterHandlers>(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const leaveRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let stopped = false;

    const { socket, close } = openSocket(getToken, {
      onConnect: enter,
      onLost: () => setStatus('reconnecting'),
    });

    function enter() {
      socket.emit('waiting.enter', { meetingId }, (ack: EnterAck) => {
        if (stopped) return;
        const answer = ack?.ok ? ack.data?.status : undefined;
        if (answer === 'waiting') setStatus('waiting');
        else if (answer === 'admitted') latest.current.onAdmitted();
        else if (answer === 'denied') latest.current.onDenied();
        else {
          // Not on the list any more, for example after a long break: ask to join again.
          latest.current.rejoin().then(
            (check) => {
              if (stopped) return;
              if (check === 'admitted') latest.current.onAdmitted();
              else enter();
            },
            (error: unknown) => {
              if (!stopped) latest.current.onProblem(error);
            },
          );
        }
      });
    }

    socket.on('waiting.admitted', (event: { meetingId?: string }) => {
      if (event?.meetingId === meetingId) latest.current.onAdmitted();
    });
    socket.on('waiting.denied', (event: { meetingId?: string }) => {
      if (event?.meetingId === meetingId) latest.current.onDenied();
    });
    leaveRef.current = () => socket.emit('waiting.leave', { meetingId });

    return () => {
      stopped = true;
      leaveRef.current = () => undefined;
      close();
    };
  }, [meetingId, getToken]);

  return { status, leave: () => leaveRef.current() };
}
