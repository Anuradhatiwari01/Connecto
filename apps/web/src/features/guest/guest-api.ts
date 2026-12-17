import type { ApiErrorBody } from '@connecto/shared';

import { ApiError } from '@/lib/api/errors';

/** Mirrors the API's GuestJoinResponseDto. */
export interface GuestJoinResponse {
  status: 'admitted';
  /** LiveKit access token for this one room, valid for a few minutes. */
  token: string;
  url: string;
  roomName: string;
  expiresAt: string;
  meetingId: string;
  role: 'participant';
  /** Opens this meeting's chat and nothing else. */
  guestToken: string;
  guestTokenExpiresAt: string;
  /** The guest's identity in the room, and in chat as `guest:<id>`. */
  participantId: string;
}

/** Mirrors the API's GuestWaitingDto (HTTP 202): the host has not let the guest in yet. */
export interface GuestWaiting {
  status: 'waiting';
  meetingId: string;
  /** Opens the waiting-room socket event, and the chat once admitted. */
  guestToken: string;
  guestTokenExpiresAt: string;
  participantId: string;
}

function asBody(value: unknown): ApiErrorBody | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { statusCode, message } = value as Partial<ApiErrorBody>;
  return typeof statusCode === 'number' && typeof message === 'string'
    ? (value as ApiErrorBody)
    : undefined;
}

/**
 * Joins with an invite token. This route is public: there is no session to attach, and the token
 * and the name go in the body, never the address or the logs of this app. The answer is either
 * a way into the room or, if the host has a waiting room, "waiting" with no media token.
 */
export async function joinAsGuest(
  inviteToken: string,
  name: string,
  signal?: AbortSignal,
): Promise<GuestJoinResponse | GuestWaiting> {
  let response: Response;
  try {
    response = await fetch('/api/meetings/join/guest', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ token: inviteToken, name }),
      cache: 'no-store',
      credentials: 'omit',
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }
  if (response.ok) return (await response.json()) as GuestJoinResponse | GuestWaiting;
  const body = asBody(await response.json().catch(() => null));
  throw new ApiError(response.status, body?.message ?? 'Something went wrong. Try again.', body);
}
