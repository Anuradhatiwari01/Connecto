import { io, type Socket } from 'socket.io-client';

/** Waits between manual reconnects, for the cases the Socket.IO client does not retry by itself. */
const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Where the Socket.IO server is. The browser connects to it directly (Next cannot proxy a
 * WebSocket upgrade), and the API allows only the web app's own origin.
 */
export function realtimeUrl(): string {
  return process.env.NEXT_PUBLIC_REALTIME_URL ?? 'http://localhost:4000';
}

/** Gives the token for the handshake: a member's access token, or a guest's credential. */
export type TokenGetter = (options?: { forceRefresh?: boolean }) => Promise<string>;

export interface RealtimeConnection {
  socket: Socket;
  /** Stops reconnecting, drops every listener and disconnects. */
  close(): void;
}

/**
 * Opens an authenticated connection to the realtime server and keeps it open until `close`.
 * `onConnect` runs every time the connection is (re)made, so the caller can join its rooms
 * again; `onLost`, if given, runs when it drops or is refused. Nothing runs after `close`.
 */
export function openSocket(
  getToken: TokenGetter,
  { onConnect, onLost }: { onConnect: () => void; onLost?: () => void },
): RealtimeConnection {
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
        // No token: the server refuses, and the caller sees it. REST calls handle sign-in.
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
    attempts = 0;
    onConnect();
  });

  socket.on('auth.expired', () => {
    freshToken = true;
  });

  socket.on('disconnect', (reason) => {
    if (stopped) return;
    onLost?.();
    if (reason === 'io server disconnect') retryLater();
  });

  socket.on('connect_error', (error) => {
    if (stopped) return;
    onLost?.();
    if (!socket.active) {
      if (error.message === 'unauthorized') freshToken = true;
      retryLater();
    }
  });

  return {
    socket,
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}
